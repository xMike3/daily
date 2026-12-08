import { FACT_TOPICS, WATCHLIST_TOPIC, type FactTopic } from "./topics";
import type { Fact, Source } from "./types";
import { watchedAmong, watchlistTitles, wikiHeaders, wikiToken } from "./wiki";

// Random Wikipedia articles from your topics, trimmed to their first two
// sentences. A seed (the day, plus a counter when you ask for more) picks the
// topics and keys the cache, so every device sees the same notes all day.

const PER_DAY = 3;
const WIKI = "https://en.wikipedia.org/w/api.php";

export async function getFacts(topicIds: string[], seed: string): Promise<Source<Fact[]>> {
  const topics = FACT_TOPICS.filter((t) => topicIds.includes(t.id) && (t.id !== WATCHLIST_TOPIC || wikiToken()));
  if (topics.length === 0) return { status: "setup", message: "Pick a few topics in Settings for your field notes." };

  const picked = shuffle(topics, hash(seed)).slice(0, PER_DAY);
  // With fewer topics than notes, the same topic gives more than one.
  while (picked.length < Math.min(PER_DAY, topics.length * 2)) picked.push(picked[picked.length % topics.length]);

  const facts = await Promise.all(picked.map((t, i) => factFor(t, `${seed}-${i}`).catch(() => null)));
  const seen = new Set<string>();
  const out = facts.filter((f): f is Fact => f !== null && !seen.has(f.title) && Boolean(seen.add(f.title)));
  if (out.length === 0) return { status: "error", message: "Wikipedia didn't answer. Try again in a bit." };
  // Checked fresh each time (the notes themselves are cached), so a star you
  // added on another device shows up here too.
  if (wikiToken()) {
    const watched = await watchedAmong(out.map((f) => f.title));
    for (const f of out) f.watched = watched.has(f.title);
  }
  return { status: "ok", data: out };
}

type Page = {
  title: string;
  extract?: string;
  fullurl?: string;
  thumbnail?: { source: string; width: number; height: number };
};

async function factFor(topic: FactTopic, seed: string): Promise<Fact | null> {
  // Watchlist notes: pick a few of your own articles, the same ones all day.
  const source: Record<string, string> = {};
  if (topic.id === WATCHLIST_TOPIC) {
    const titles = shuffle(await watchlistTitles(), hash(seed)).slice(0, 8);
    if (titles.length === 0) return null;
    source.titles = titles.join("|");
  } else {
    source.generator = "search";
    source.gsrsearch = `incategory:${topic.categories.map((c) => c.replace(/ /g, "_")).join("|")}`;
    source.gsrsort = "random";
    source.gsrnamespace = "0";
    source.gsrlimit = "8";
  }
  const params = new URLSearchParams({
    action: "query",
    format: "json",
    formatversion: "2",
    ...source,
    prop: "extracts|pageimages|info",
    exintro: "1",
    explaintext: "1",
    exsentences: "2",
    exlimit: "8",
    piprop: "thumbnail",
    pithumbsize: "320",
    pilimit: "8",
    inprop: "url",
    // Echoed back by the API; here it just makes each seed its own cache entry.
    requestid: seed,
  });
  const res = await fetch(`${WIKI}?${params}`, {
    // Public reads: no account token, so the cached copy holds nothing private.
    headers: { "user-agent": wikiHeaders()["user-agent"] },
    next: { revalidate: 86400 },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return null;
  const body = (await res.json()) as { query?: { pages?: Page[] } };
  const pages = (body.query?.pages ?? []).filter(readable);
  // Prefer one with a picture, but a good sentence beats a pretty one.
  const page = pages.find((p) => p.thumbnail) ?? pages[0];
  if (!page) return null;
  return {
    topic: topic.id,
    title: page.title,
    text: tidy(page.extract!),
    url: page.fullurl ?? `https://en.wikipedia.org/wiki/${encodeURIComponent(page.title.replace(/ /g, "_"))}`,
    image: page.thumbnail?.source,
  };
}

/** Drops pronunciation and etymology asides like "(German: [ˈbaʊ.haʊs])". */
function tidy(text: string) {
  return text
    .replace(/\s*\((?:[^()]*[[:;][^()]*)\)/g, "")
    .replace(/\s+([,.])/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

function readable(p: Page) {
  const text = p.extract?.trim() ?? "";
  return (
    text.length >= 80 &&
    !/may refer to|can refer to|is a list of/i.test(text) &&
    !/^(List|Lists|Index|Outline|Timeline|Glossary) of /.test(p.title)
  );
}

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

function shuffle<T>(items: T[], seed: number): T[] {
  const out = [...items];
  let x = seed || 1;
  for (let i = out.length - 1; i > 0; i--) {
    x = (Math.imul(x, 1103515245) + 12345) >>> 0;
    const j = x % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
