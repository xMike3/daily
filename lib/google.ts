import type { NextRequest } from "next/server";
import { loadDoc, saveDoc } from "./store";
import type { CalEvent, Inbox } from "./types";

// "Sign in with Google": read-only Gmail and Calendar through Google's own
// APIs, for one or more accounts (personal, work). Needs a free OAuth client
// from Google Cloud (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET). Refresh tokens
// live server-side in storage and never reach the browser.

const DOC = "daily:google:v1";
const MAX_ACCOUNTS = 4;

export const GMAIL_SCOPE = "https://www.googleapis.com/auth/gmail.readonly";
export const CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar.readonly";

export const GOOGLE_SCOPES = [
  "openid",
  "email",
  GMAIL_SCOPE,
  CALENDAR_SCOPE,
];

export type GoogleAccount = { email: string; refreshToken: string; scopes: string[]; addedAt: string };

export function googleConfigured() {
  return Boolean(process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim());
}

/** Google only accepts redirects it was told about, so use the one stable address. */
export function appOrigin(req: NextRequest) {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/+$/, "");
  if (process.env.VERCEL_ENV === "production" && process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  }
  return req.nextUrl.origin;
}

export function authUrl(req: NextRequest, state: string) {
  const p = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!.trim(),
    redirect_uri: `${appOrigin(req)}/api/google/callback`,
    response_type: "code",
    scope: GOOGLE_SCOPES.join(" "),
    access_type: "offline",
    // Always show the account picker and hand back a refresh token.
    prompt: "consent select_account",
    include_granted_scopes: "true",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${p}`;
}

export async function listAccounts(): Promise<GoogleAccount[]> {
  return (await loadDoc<GoogleAccount[]>(DOC)) ?? [];
}

/** Trades the sign-in code for tokens and remembers the account. */
export async function connectAccount(req: NextRequest, code: string): Promise<string> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID!.trim(),
      client_secret: process.env.GOOGLE_CLIENT_SECRET!.trim(),
      redirect_uri: `${appOrigin(req)}/api/google/callback`,
      grant_type: "authorization_code",
    }),
    cache: "no-store",
  });
  const body = (await res.json()) as { refresh_token?: string; access_token?: string; id_token?: string; expires_in?: number; scope?: string };
  if (!res.ok || !body.id_token) throw new Error("token exchange failed");
  // The ID token came straight from Google over TLS, so its claims can be read as-is.
  const claims = JSON.parse(Buffer.from(body.id_token.split(".")[1], "base64url").toString("utf8")) as { email?: string };
  const email = claims.email?.toLowerCase();
  if (!email) throw new Error("no email in token");
  // Google lets people untick either box; use whatever was allowed.
  const scopes = (body.scope?.split(" ") ?? []).filter((s) => s === GMAIL_SCOPE || s === CALENDAR_SCOPE);
  if (scopes.length === 0) throw new Error("missing scopes");

  const accounts = await listAccounts();
  const existing = accounts.find((a) => a.email === email);
  const refreshToken = body.refresh_token ?? existing?.refreshToken;
  if (!refreshToken) throw new Error("no refresh token");
  const next = [...accounts.filter((a) => a.email !== email), { email, refreshToken, scopes, addedAt: new Date().toISOString() }];
  if (next.length > MAX_ACCOUNTS) throw new Error("too many accounts");
  await saveDoc(DOC, next);
  if (body.access_token) tokens.set(email, { token: body.access_token, exp: Date.now() + (body.expires_in ?? 3000) * 1000 });
  return email;
}

export async function disconnectAccount(email: string): Promise<void> {
  const accounts = await listAccounts();
  const acc = accounts.find((a) => a.email === email);
  if (!acc) return;
  // Tell Google too, so the app disappears from the account's security page.
  await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(acc.refreshToken)}`, { method: "POST" }).catch(() => {});
  tokens.delete(email);
  await saveDoc(
    DOC,
    accounts.filter((a) => a.email !== email),
  );
}

// ---- access tokens ----

export class ReconnectNeeded extends Error {}

const tokens = new Map<string, { token: string; exp: number }>();

async function accessToken(acc: GoogleAccount): Promise<string> {
  const cached = tokens.get(acc.email);
  if (cached && cached.exp - 60_000 > Date.now()) return cached.token;
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID!.trim(),
      client_secret: process.env.GOOGLE_CLIENT_SECRET!.trim(),
      refresh_token: acc.refreshToken,
      grant_type: "refresh_token",
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  const body = (await res.json()) as { access_token?: string; expires_in?: number; error?: string };
  if (body.error === "invalid_grant") throw new ReconnectNeeded(acc.email);
  if (!res.ok || !body.access_token) throw new Error(`token refresh ${res.status}`);
  tokens.set(acc.email, { token: body.access_token, exp: Date.now() + (body.expires_in ?? 3000) * 1000 });
  return body.access_token;
}

async function gget<T>(acc: GoogleAccount, url: string): Promise<T> {
  const res = await fetch(url, {
    headers: { authorization: `Bearer ${await accessToken(acc)}` },
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (res.status === 401) {
    tokens.delete(acc.email);
    throw new ReconnectNeeded(acc.email);
  }
  if (!res.ok) throw new Error(`google ${res.status}`);
  return (await res.json()) as T;
}

// ---- Gmail ----

const GMAIL = "https://gmail.googleapis.com/gmail/v1/users/me";

export async function gmailInbox(acc: GoogleAccount, query: string, max: number): Promise<Inbox> {
  const list = await gget<{ messages?: { id: string }[]; nextPageToken?: string; resultSizeEstimate?: number }>(
    acc,
    `${GMAIL}/messages?${new URLSearchParams({ q: query, maxResults: "500", fields: "messages/id,nextPageToken,resultSizeEstimate" })}`,
  );
  const ids = (list.messages ?? []).map((m) => m.id);
  // Exact up to 500; past that, Gmail's own estimate is close enough.
  const unread = list.nextPageToken ? Math.max(ids.length, list.resultSizeEstimate ?? 0) : ids.length;

  const items = await Promise.all(
    ids.slice(0, max).map(async (id) => {
      const m = await gget<{ id: string; threadId: string; labelIds?: string[]; internalDate?: string; payload?: { headers?: { name: string; value: string }[] } }>(
        acc,
        `${GMAIL}/messages/${id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&fields=id,threadId,labelIds,internalDate,payload/headers`,
      );
      const header = (n: string) => m.payload?.headers?.find((h) => h.name.toLowerCase() === n.toLowerCase())?.value ?? "";
      return {
        id: m.id,
        from: senderName(header("From")),
        subject: header("Subject").trim() || "(no subject)",
        date: new Date(Number(m.internalDate) || Date.now()).toISOString(),
        url: `https://mail.google.com/mail/?authuser=${encodeURIComponent(acc.email)}#inbox/${m.threadId}`,
        important: Boolean(m.labelIds?.includes("IMPORTANT")),
      };
    }),
  );
  items.sort((a, b) => b.date.localeCompare(a.date));
  return {
    account: acc.email,
    unread,
    items,
    webUrl: `https://mail.google.com/mail/?authuser=${encodeURIComponent(acc.email)}#inbox`,
  };
}

/** `"Ana Ruiz" <ana@x.com>` → Ana Ruiz */
function senderName(from: string) {
  const m = from.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>/);
  return (m ? m[1].trim() || m[2] : from.trim()) || "Unknown sender";
}

// ---- Calendar ----

const CAL = "https://www.googleapis.com/calendar/v3";

type GEvent = {
  id: string;
  status?: string;
  summary?: string;
  location?: string;
  eventType?: string;
  start?: { date?: string; dateTime?: string };
  end?: { date?: string; dateTime?: string };
  attendees?: { self?: boolean; responseStatus?: string }[];
};

/** Every calendar the account shows in Google Calendar, merged. */
export async function calendarEvents(acc: GoogleAccount, from: Date, to: Date): Promise<CalEvent[]> {
  const list = await gget<{ items?: { id: string; selected?: boolean; primary?: boolean; hidden?: boolean }[] }>(
    acc,
    `${CAL}/users/me/calendarList?minAccessRole=reader&fields=items(id,selected,primary,hidden)`,
  );
  const calendars = (list.items ?? []).filter((c) => (c.selected || c.primary) && !c.hidden);

  const perCalendar = await Promise.all(
    calendars.map(async (c) => {
      const q = new URLSearchParams({
        timeMin: from.toISOString(),
        timeMax: to.toISOString(),
        singleEvents: "true",
        orderBy: "startTime",
        maxResults: "100",
        fields: "items(id,status,summary,location,eventType,start,end,attendees(self,responseStatus))",
      });
      const body = await gget<{ items?: GEvent[] }>(acc, `${CAL}/calendars/${encodeURIComponent(c.id)}/events?${q}`).catch(
        () => ({ items: [] as GEvent[] }),
      );
      return (body.items ?? []).flatMap((e): CalEvent[] => {
        if (e.status === "cancelled" || e.eventType === "workingLocation") return [];
        if (e.attendees?.some((a) => a.self && a.responseStatus === "declined")) return [];
        const title = e.summary?.trim() || "Busy";
        const location = e.location?.trim() || undefined;
        if (e.start?.date) {
          return [{ id: `${c.id}|${e.id}`, title, location, allDay: true, start: e.start.date, end: e.end?.date ?? e.start.date }];
        }
        if (!e.start?.dateTime) return [];
        return [
          {
            id: `${c.id}|${e.id}`,
            title,
            location,
            allDay: false,
            start: new Date(e.start.dateTime).toISOString(),
            end: new Date(e.end?.dateTime ?? e.start.dateTime).toISOString(),
          },
        ];
      });
    }),
  );
  return perCalendar.flat();
}
