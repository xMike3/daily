import ical from "node-ical";
import type { CalEvent, Source } from "./types";
import { demoEvents, isDemo } from "./demo";
import { CALENDAR_SCOPE, calendarEvents, listAccounts } from "./google";

// Events from Google sign-ins (every calendar each account shows) plus any
// private iCal (ICS) links, e.g. Google Calendar's "Secret address in iCal
// format". Outlook and iCloud links work too.

export function calendarUrls(): string[] {
  return (process.env.CALENDAR_ICS_URLS ?? "")
    .split(/[\s,]+/)
    .map((u) => u.trim().replace(/^webcal:\/\//i, "https://"))
    .filter(Boolean);
}

export async function getEvents(from: Date, to: Date): Promise<Source<CalEvent[]>> {
  if (isDemo()) return { status: "ok", data: demoEvents(), demo: true };
  const urls = calendarUrls();
  const google = (await listAccounts().catch(() => [])).filter((a) => a.scopes.includes(CALENDAR_SCOPE));
  if (urls.length === 0 && google.length === 0) {
    return { status: "setup", message: "Sign in with Google in Settings to see your calendar." };
  }

  // Pad the window a day each side: all-day events are parsed in the server's
  // timezone, and the browser does the final today/tomorrow bucketing.
  const lo = new Date(from.getTime() - 86_400_000);
  const hi = new Date(to.getTime() + 86_400_000);

  const results = await Promise.allSettled([
    ...google.map((a) => calendarEvents(a, lo, hi)),
    ...urls.map((u) => readCalendar(u, lo, hi)),
  ]);
  const events = results.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
  if (results.every((r) => r.status === "rejected")) {
    return {
      status: "error",
      message: google.length
        ? "Couldn't read your Google calendar. If it keeps happening, sign in again in Settings."
        : "Couldn't read your calendar link. Check that CALENDAR_ICS_URLS is the full private address.",
    };
  }

  // The same event can arrive twice (a Google sign-in and an iCal link of the
  // same calendar), with different ids, so match on title and time too.
  const seen = new Set<string>();
  const unique = events.filter((e) => {
    const keys = [e.id, `${e.title}|${e.start}`];
    if (keys.some((k) => seen.has(k))) return false;
    keys.forEach((k) => seen.add(k));
    return true;
  });
  unique.sort((a, b) => a.start.localeCompare(b.start));
  return { status: "ok", data: unique };
}

async function readCalendar(url: string, from: Date, to: Date): Promise<CalEvent[]> {
  const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`Calendar responded ${res.status}`);
  const data = ical.sync.parseICS(await res.text());

  const out: CalEvent[] = [];
  for (const item of Object.values(data)) {
    if (!item || item.type !== "VEVENT") continue;
    if (item.status === "CANCELLED") continue;
    for (const inst of ical.expandRecurringEvent(item, { from, to, expandOngoing: true })) {
      const title = text(inst.summary) || "Busy";
      const location = text(item.location) || undefined;
      if (inst.isFullDay) {
        const start = dateOnly(inst.start);
        const end = inst.end ? dateOnly(inst.end) : nextDay(start);
        out.push({ id: `${item.uid}|${start}`, title, location, allDay: true, start, end: end > start ? end : nextDay(start) });
      } else {
        const start = inst.start.toISOString();
        const end = (inst.end ?? inst.start).toISOString();
        out.push({ id: `${item.uid}|${start}`, title, location, allDay: false, start, end });
      }
    }
  }
  return out;
}

// node-ical can hand back plain strings or { val, params } objects.
function text(v: unknown): string {
  if (typeof v === "string") return v.trim();
  if (v && typeof v === "object" && "val" in v) return String((v as { val: unknown }).val).trim();
  return "";
}

// All-day dates come back as local midnight of the server's timezone.
function dateOnly(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function nextDay(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return dateOnly(new Date(y, m - 1, d + 1));
}
