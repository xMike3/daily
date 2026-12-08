// Your Wikipedia account, through an "owner-only" OAuth token (made in a
// minute on meta.wikimedia.org, no review needed): field notes can come from
// articles on your watchlist, and any note can be saved to it for later.

const API = "https://en.wikipedia.org/w/api.php";

export function wikiToken() {
  return process.env.WIKIPEDIA_TOKEN?.trim() || null;
}

export function wikiHeaders(): Record<string, string> {
  const site = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  const ua = `daily-briefing/1.0 (personal dashboard${site ? `; https://${site}` : ""})`;
  const token = wikiToken();
  return token ? { "user-agent": ua, authorization: `Bearer ${token}` } : { "user-agent": ua };
}

async function api<T>(params: Record<string, string>, init: RequestInit = {}): Promise<T> {
  const qs = new URLSearchParams({ format: "json", formatversion: "2", ...params });
  const res = await fetch(init.method === "POST" ? API : `${API}?${qs}`, {
    ...init,
    headers: { ...wikiHeaders(), ...(init.method === "POST" ? { "content-type": "application/x-www-form-urlencoded" } : {}) },
    body: init.method === "POST" ? qs : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`wikipedia ${res.status}`);
  return (await res.json()) as T;
}

let nameCache: { at: number; name: string | null } | null = null;

/** The signed-in account's name, or null if there's no token or it stopped working. */
export async function wikiUser(): Promise<string | null> {
  if (!wikiToken()) return null;
  if (nameCache && Date.now() - nameCache.at < 600_000) return nameCache.name;
  const body = await api<{ query?: { userinfo?: { name: string; anon?: boolean } } }>({ action: "query", meta: "userinfo" }).catch(
    () => null,
  );
  const info = body?.query?.userinfo;
  const name = info && !info.anon ? info.name : null;
  nameCache = { at: Date.now(), name };
  return name;
}

let watchCache: { at: number; titles: string[] } | null = null;

/** Article titles on your watchlist (main namespace only). */
export async function watchlistTitles(): Promise<string[]> {
  if (!wikiToken()) return [];
  if (watchCache && Date.now() - watchCache.at < 3_600_000) return watchCache.titles;
  const body = await api<{ watchlistraw?: { title: string }[] }>({
    action: "query",
    list: "watchlistraw",
    wrnamespace: "0",
    wrlimit: "max",
  });
  const titles = (body.watchlistraw ?? []).map((p) => p.title);
  watchCache = { at: Date.now(), titles };
  return titles;
}

/** Which of these titles are on your watchlist right now. */
export async function watchedAmong(titles: string[]): Promise<Set<string>> {
  if (!wikiToken() || titles.length === 0) return new Set();
  const body = await api<{ query?: { pages?: { title: string; watched?: boolean }[] } }>({
    action: "query",
    prop: "info",
    inprop: "watched",
    titles: titles.join("|"),
  }).catch(() => null);
  return new Set((body?.query?.pages ?? []).filter((p) => p.watched).map((p) => p.title));
}

/** Adds a page to your watchlist, or takes it off. */
export async function setWatched(title: string, on: boolean): Promise<void> {
  const tokens = await api<{ query?: { tokens?: { watchtoken?: string } } }>({ action: "query", meta: "tokens", type: "watch" });
  const token = tokens.query?.tokens?.watchtoken;
  if (!token || token === "+\\") throw new Error("not signed in");
  const params: Record<string, string> = { action: "watch", titles: title, token };
  if (!on) params.unwatch = "1";
  const body = await api<{ error?: unknown }>(params, { method: "POST" });
  if (body.error) throw new Error("watch failed");
  watchCache = null;
}
