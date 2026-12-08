import { ImapFlow } from "imapflow";
import type { Inbox, Source } from "./types";
import { demoInbox, isDemo } from "./demo";
import { GMAIL_SCOPE, gmailInbox, listAccounts, ReconnectNeeded } from "./google";

// Unread mail from every connected account: Google sign-ins through the
// Gmail API, plus the app-password account over IMAP (read-only, headers
// only, so nothing gets marked as read) unless it's already signed in.

const DEFAULT_QUERY = "in:inbox category:primary is:unread";
const MAX_ITEMS = 6;
const CACHE_MS = 90_000;

const cache = new Map<string, { at: number; value: Inbox }>();

export function emailConfigured() {
  return Boolean(process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD);
}

export async function getInbox(fresh = false): Promise<Source<Inbox[]>> {
  if (isDemo()) return { status: "ok", data: [demoInbox()], demo: true };

  const google = (await listAccounts().catch(() => [])).filter((a) => a.scopes.includes(GMAIL_SCOPE));
  const imapUser = process.env.GMAIL_USER?.trim().toLowerCase();
  const useImap = emailConfigured() && !google.some((a) => a.email === imapUser);
  if (google.length === 0 && !useImap) {
    return { status: "setup", message: "Sign in with Google in Settings to see your inbox." };
  }

  const query = process.env.EMAIL_QUERY || DEFAULT_QUERY;
  const jobs: { account: string; read: () => Promise<Inbox> }[] = [
    ...google.map((a) => ({ account: a.email, read: () => gmailInbox(a, query, MAX_ITEMS) })),
    ...(useImap ? [{ account: imapUser!, read: readInbox }] : []),
  ];

  const inboxes = await Promise.all(
    jobs.map(async ({ account, read }): Promise<Inbox> => {
      const hit = cache.get(account);
      if (!fresh && hit && Date.now() - hit.at < CACHE_MS) return hit.value;
      try {
        const value = await read();
        cache.set(account, { at: Date.now(), value });
        return value;
      } catch (err) {
        return { account, unread: 0, items: [], error: describe(err) };
      }
    }),
  );
  if (inboxes.every((i) => i.error)) return { status: "error", message: inboxes[0].error! };
  return { status: "ok", data: inboxes };
}

async function readInbox(): Promise<Inbox> {
  const user = process.env.GMAIL_USER!;
  const client = new ImapFlow({
    host: process.env.IMAP_HOST || "imap.gmail.com",
    port: Number(process.env.IMAP_PORT || 993),
    secure: true,
    auth: { user, pass: process.env.GMAIL_APP_PASSWORD!.replace(/\s+/g, "") },
    logger: false,
    disableAutoIdle: true,
    connectionTimeout: 10_000,
    greetingTimeout: 8_000,
    socketTimeout: 20_000,
  });

  await client.connect();
  try {
    const lock = await client.getMailboxLock("INBOX", { readOnly: true });
    try {
      const gmail = client.capabilities.has("X-GM-EXT-1");
      const found = gmail
        ? await client.search({ gmraw: process.env.EMAIL_QUERY || DEFAULT_QUERY }, { uid: true })
        : await client.search({ seen: false }, { uid: true });
      const uids = (found || []).sort((a, b) => b - a);
      const latest = uids.slice(0, MAX_ITEMS);

      const items =
        latest.length === 0
          ? []
          : (
              await client.fetchAll(
                latest,
                { uid: true, envelope: true, internalDate: true, threadId: gmail, labels: gmail },
                { uid: true },
              )
            ).map((m) => {
              const sender = m.envelope?.from?.[0];
              const date = m.envelope?.date ?? m.internalDate;
              return {
                id: String(m.uid),
                from: sender?.name || sender?.address || "Unknown sender",
                subject: m.envelope?.subject?.trim() || "(no subject)",
                date: date ? new Date(date).toISOString() : new Date().toISOString(),
                url: gmail && m.threadId ? threadUrl(user, m.threadId) : undefined,
                important: Boolean(m.labels?.has("\\Important")),
              };
            });

      items.sort((a, b) => b.date.localeCompare(a.date));
      return {
        account: user.toLowerCase(),
        unread: uids.length,
        items,
        webUrl: gmail ? `https://mail.google.com/mail/?authuser=${encodeURIComponent(user)}#inbox` : undefined,
      };
    } finally {
      lock.release();
    }
  } finally {
    await client.logout().catch(() => client.close());
  }
}

function threadUrl(user: string, threadId: string) {
  const hex = BigInt(threadId).toString(16);
  return `https://mail.google.com/mail/?authuser=${encodeURIComponent(user)}#inbox/${hex}`;
}

function describe(err: unknown): string {
  if (err instanceof ReconnectNeeded) return `Google signed ${err.message} out. Sign in again in Settings.`;
  const e = err as { authenticationFailed?: boolean; code?: string; message?: string };
  if (e?.authenticationFailed) {
    return "Gmail refused the sign-in. GMAIL_APP_PASSWORD must be a 16-letter app password, not your normal password.";
  }
  if (e?.code === "ETIMEDOUT" || e?.code === "ECONNREFUSED" || e?.code === "ENOTFOUND") {
    return "Couldn't reach the mail server. It'll try again on the next refresh.";
  }
  return "Couldn't read your inbox right now. It'll try again on the next refresh.";
}
