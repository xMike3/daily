import { XMLParser } from "fast-xml-parser";
import { NEWS_TOPICS, type Settings } from "./state";
import type { Area } from "./place";
import { regionFor } from "./regions";
import type { Headline, NewsGroup, Source } from "./types";

// Local papers first, then Google News topics (no key) and any custom feeds.
// Capped on purpose: enough to stay informed, not enough to doomscroll.

const LOCAL_MAX = 5;
const GENERAL_MAX = 4;
/** Older stories only show if a feed has nothing fresher. */
const FRESH_HOURS = 36;

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@" });

type Feed = { url: string; topic: string; source?: string };

export async function getNews(settings: Settings, area: Area | null): Promise<Source<NewsGroup[]>> {
  const local = settings.newsTopics.includes("LOCAL") && area ? localFeeds(settings, area) : null;
  const general = generalFeeds(settings);
  if (!local && general.length === 0) return { status: "setup", message: "Pick at least one news topic in Settings." };

  const [localLists, generalLists] = await Promise.all([
    Promise.all((local?.feeds ?? []).map((f) => readFeed(f).catch(() => [] as Headline[]))),
    Promise.all(general.map((f) => readFeed(f).catch(() => [] as Headline[]))),
  ]);

  const seen = new Set<string>();
  const groups: NewsGroup[] = [];
  const localItems = roundRobin(localLists, local && general.length === 0 ? LOCAL_MAX + 2 : LOCAL_MAX, seen);
  if (local && localItems.length) groups.push({ id: "local", title: local.title, items: localItems });
  const generalItems = roundRobin(generalLists, localItems.length ? GENERAL_MAX : GENERAL_MAX + 2, seen);
  if (generalItems.length) groups.push({ id: "general", title: "Headlines", items: generalItems });

  if (groups.length === 0) return { status: "error", message: "Couldn't load headlines right now. They'll refresh soon." };
  return { status: "ok", data: groups };
}

/** One from each feed in turn, so a busy feed doesn't crowd out the rest. */
function roundRobin(lists: Headline[][], max: number, seen: Set<string>): Headline[] {
  const out: Headline[] = [];
  for (let i = 0; out.length < max && lists.some((l) => i < l.length); i++) {
    for (const list of lists) {
      const h = list[i];
      if (!h || out.length >= max) continue;
      const key = h.title.toLowerCase().replace(/\W+/g, "").slice(0, 60);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(h);
    }
  }
  return out;
}

function googleQuery(s: Settings) {
  const [gl, lang] = s.newsRegion.split(":");
  const hl = lang.includes("-") ? lang : `${lang}-${gl}`;
  return `hl=${hl}&gl=${gl}&ceid=${gl}:${lang}`;
}

function localFeeds(s: Settings, area: Area): { title: string; feeds: Feed[] } | null {
  const region = regionFor(area);
  const title = area.city ?? region?.name ?? area.name;
  if (region) {
    return {
      title,
      feeds: region.sources.map((src) => ({
        url:
          src.url ??
          `https://news.google.com/rss/search?q=${encodeURIComponent(`site:${src.site} when:2d`)}&hl=es&gl=ES&ceid=ES:es`,
        topic: "",
        source: src.name,
      })),
    };
  }
  if (!area.city) return null;
  return {
    title,
    feeds: [{ url: `https://news.google.com/rss/search?q=${encodeURIComponent(area.city)}&${googleQuery(s)}`, topic: "" }],
  };
}

function generalFeeds(s: Settings): Feed[] {
  const q = googleQuery(s);
  const label = (id: string) => NEWS_TOPICS.find((t) => t.id === id)?.label ?? id;
  const feeds: Feed[] = [];
  for (const topic of s.newsTopics) {
    if (topic === "LOCAL") continue;
    if (topic === "TOP") feeds.push({ url: `https://news.google.com/rss?${q}`, topic: label(topic) });
    else feeds.push({ url: `https://news.google.com/rss/headlines/section/topic/${topic}?${q}`, topic: label(topic) });
  }
  for (const url of s.customFeeds) feeds.push({ url, topic: "" });
  return feeds;
}

async function readFeed(feed: Feed): Promise<Headline[]> {
  const res = await fetch(feed.url, {
    next: { revalidate: 1200 },
    signal: AbortSignal.timeout(8000),
    headers: { "user-agent": "daily-briefing/1.0", accept: "application/rss+xml, application/atom+xml, application/xml;q=0.9" },
  });
  if (!res.ok) throw new Error(String(res.status));
  const doc = parser.parse(await res.text());
  return freshFirst(parseItems(doc, feed));
}

function parseItems(doc: Record<string, any>, feed: Feed): Headline[] {
  // RSS 2.0
  const channel = doc?.rss?.channel;
  if (channel) {
    const site = feed.source ?? textOf(channel.title);
    return toArray(channel.item).flatMap((it: Record<string, unknown>) => {
      const source = textOf(it.source) || site;
      let title = textOf(it.title);
      for (const s of [source, feed.source]) {
        if (s && title.endsWith(` - ${s}`)) title = title.slice(0, -(s.length + 3));
      }
      const url = textOf(it.link);
      const published = dateOf(it.pubDate ?? it["dc:date"]);
      return title && isHttp(url) ? [{ title, source: feed.source ?? source, url, topic: feed.topic, published }] : [];
    });
  }

  // Atom
  const atom = doc?.feed;
  if (atom) {
    const site = feed.source ?? textOf(atom.title);
    return toArray(atom.entry).flatMap((e: Record<string, unknown>) => {
      const links = toArray(e.link) as Record<string, string>[];
      const url = (links.find((l) => !l["@rel"] || l["@rel"] === "alternate") ?? links[0])?.["@href"] ?? "";
      const title = textOf(e.title);
      const published = dateOf(e.published ?? e.updated);
      return title && isHttp(url) ? [{ title, source: site, url, topic: feed.topic, published }] : [];
    });
  }
  return [];
}

/** Newest first; stale stories drop out unless that's all there is. */
function freshFirst(items: Headline[]): Headline[] {
  const time = (h: Headline) => (h.published ? Date.parse(h.published) : 0);
  const sorted = items.some((h) => h.published) ? [...items].sort((a, b) => time(b) - time(a)) : items;
  const cutoff = Date.now() - FRESH_HOURS * 3600_000;
  const fresh = sorted.filter((h) => !h.published || time(h) >= cutoff);
  return (fresh.length ? fresh : sorted).slice(0, 10);
}

function toArray<T>(v: T | T[] | undefined): T[] {
  return v === undefined ? [] : Array.isArray(v) ? v : [v];
}

function textOf(v: unknown): string {
  if (typeof v === "string" || typeof v === "number") return decode(String(v));
  if (v && typeof v === "object" && "#text" in v) return decode(String((v as Record<string, unknown>)["#text"]));
  return "";
}

function dateOf(v: unknown): string | undefined {
  const t = Date.parse(textOf(v));
  return Number.isNaN(t) ? undefined : new Date(t).toISOString();
}

function decode(s: string) {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1") // some feeds escape their CDATA, leaving it in the text
    .replace(/<[^>]*>/g, "")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function isHttp(url: string) {
  return /^https?:\/\//i.test(url);
}
