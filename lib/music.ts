import type postgres from "postgres";
import { bestImage, sp, type SpArtist, type SpTrack } from "./spotify";
import { db, ensureTables, loadDoc, saveDoc } from "./store";
import type {
  GenreRec,
  GenreShare,
  Listen,
  MusicData,
  MusicRange,
  MusicSummary,
  NowPlaying,
  RankedArtist,
  RankedTrack,
  SpotifyTerm,
  SpotifyTop,
} from "./types";

// Listening history and what to make of it. Spotify only remembers your last
// 50 plays, so with Postgres every play is copied into daily.listens: when
// the music page opens, and every 20 minutes from a Supabase cron job.
// Genres come from Spotify's artist data, with MusicBrainz filling the gaps
// (Spotify leaves many artists unclassified). No AI anywhere: suggestions
// are genres that sit next to yours on Spotify that you haven't played.

const UA = "DailyBriefing/1.0 (https://daily-nine-lovat.vercel.app)";
const SYNC_DOC = "daily:music:sync:v1";
const RECS_DOC = "daily:music:recs:v1";
const CRON_DOC = "daily:cron:v1";

// ---- tables ----

let ready: Promise<void> | null = null;
function ensureMusicTables(sql: postgres.Sql): Promise<void> {
  ready ??= (async () => {
    await ensureTables(sql);
    await sql`
      create table if not exists daily.listens (
        played_at timestamptz primary key,
        track_id text not null,
        track text not null,
        artists jsonb not null,
        album text not null default '',
        image text,
        ms integer not null,
        url text not null default ''
      )`;
    await sql`alter table daily.listens enable row level security`;
    await sql`
      create table if not exists daily.artists (
        id text primary key,
        name text not null,
        genres text[] not null default '{}',
        image text,
        source text not null default 'spotify',
        fetched_at timestamptz not null default now()
      )`;
    await sql`alter table daily.artists enable row level security`;
    // Lets the Supabase cron job read the key the sync endpoint expects,
    // without anyone copying a secret around.
    const fn = await sql`select 1 from pg_proc where proname = 'cron_key' and pronamespace = 'daily'::regnamespace`;
    if (fn.length === 0) {
      await sql`
        create function daily.cron_key() returns text language sql stable security definer set search_path = ''
        as $$ select data->>'key' from daily.state where key = 'daily:cron:v1' $$`;
      await sql`revoke all on function daily.cron_key() from public`;
      await sql`grant execute on function daily.cron_key() to postgres`.catch(() => {});
    }
  })().catch((err) => {
    ready = null;
    throw err;
  });
  return ready;
}

/** The value the cron job must send in x-cron-key. Made on first use. */
export async function cronKey(): Promise<string> {
  const doc = await loadDoc<{ key: string }>(CRON_DOC);
  if (doc?.key) return doc.key;
  const key = (crypto.randomUUID() + crypto.randomUUID()).replace(/-/g, "");
  await saveDoc(CRON_DOC, { key });
  return key;
}

// ---- syncing plays ----

type Recent = { items: { track: SpTrack; played_at: string }[] };

function toListen(track: SpTrack, at: string): Listen {
  return {
    at,
    trackId: track.id,
    track: track.name,
    artists: track.artists.map((a) => ({ id: a.id, name: a.name })),
    album: track.album?.name ?? "",
    image: bestImage(track.album?.images, 120),
    ms: track.duration_ms,
    url: track.external_urls?.spotify ?? "",
  };
}

let lastSync = 0;
let recentCache: { at: number; listens: Listen[] } | null = null;

/** Copies new plays into storage. Skips when it ran in the last few minutes. */
export async function syncListens(force = false): Promise<number> {
  const sql = db();
  if (!sql) return 0;
  if (!force && Date.now() - lastSync < 3 * 60_000) return 0;
  lastSync = Date.now();
  await ensureMusicTables(sql);
  // Always the latest 50; plays already stored are skipped by their timestamp.
  const res = await sp<Recent>("/me/player/recently-played", { limit: "50" });
  const listens = (res?.items ?? []).filter((i) => i.track?.id).map((i) => toListen(i.track, i.played_at));
  let added = 0;
  for (const l of listens) {
    const r = await sql`
      insert into daily.listens (played_at, track_id, track, artists, album, image, ms, url)
      values (${l.at}, ${l.trackId}, ${l.track}, ${sql.json(l.artists)}, ${l.album}, ${l.image}, ${l.ms}, ${l.url})
      on conflict (played_at) do nothing`;
    added += r.count;
  }
  await fillGenres(sql);
  await saveDoc(SYNC_DOC, { at: new Date().toISOString(), added });
  return added;
}

async function recentPlays(): Promise<Listen[]> {
  if (recentCache && Date.now() - recentCache.at < 60_000) return recentCache.listens;
  const res = await sp<Recent>("/me/player/recently-played", { limit: "50" });
  const listens = (res?.items ?? []).filter((i) => i.track?.id).map((i) => toListen(i.track, i.played_at));
  recentCache = { at: Date.now(), listens };
  return listens;
}

// ---- genres ----

type ArtistInfo = { id: string; name: string; genres: string[]; image: string | null };

/** Looks up artists we haven't classified yet, a few per run to stay polite. */
async function fillGenres(sql: postgres.Sql) {
  const missing = await sql`
    select distinct a->>'id' as id, a->>'name' as name
    from daily.listens l, jsonb_array_elements(l.artists) a
    where not exists (select 1 from daily.artists x where x.id = a->>'id')
    limit 12`;
  let mbLeft = 4;
  for (const m of missing) {
    const info = await lookupArtist(m.id as string, m.name as string, mbLeft > 0);
    if (info.source === "musicbrainz") mbLeft--;
    await sql`
      insert into daily.artists (id, name, genres, image, source)
      values (${info.id}, ${info.name}, ${info.genres}, ${info.image}, ${info.source})
      on conflict (id) do update set genres = excluded.genres, image = excluded.image, source = excluded.source, fetched_at = now()`;
  }
}

const memArtists = new Map<string, ArtistInfo>();

async function lookupArtist(id: string, name: string, allowMb: boolean) {
  let info: ArtistInfo = { id, name, genres: [], image: null };
  try {
    const a = await sp<SpArtist>(`/artists/${encodeURIComponent(id)}`);
    if (a) info = { id, name: a.name, genres: a.genres ?? [], image: bestImage(a.images, 120) };
  } catch {
    // keep the name we already had
  }
  let source = info.genres.length ? "spotify" : "none";
  if (!info.genres.length && allowMb) {
    const mb = await musicbrainzGenres(info.name);
    if (mb.length) {
      info.genres = mb;
      source = "musicbrainz";
    }
  }
  memArtists.set(id, info);
  return { ...info, source };
}

let mbGenreList: Promise<Set<string>> | null = null;
let mbLast = 0;

async function musicbrainzGenres(name: string): Promise<string[]> {
  try {
    mbGenreList ??= fetch("https://musicbrainz.org/ws/2/genre/all?fmt=txt", {
      headers: { "user-agent": UA },
      next: { revalidate: 7 * 86_400 },
    })
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error("mb list"))))
      .then(
        (t) =>
          new Set(
            t
              .split("\n")
              .map((g) => g.trim().toLowerCase())
              .filter(Boolean),
          ),
      )
      .catch((err) => {
        mbGenreList = null;
        throw err;
      });
    const genres = await mbGenreList;
    // MusicBrainz allows one request a second.
    const wait = 1100 - (Date.now() - mbLast);
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    mbLast = Date.now();
    const q = encodeURIComponent(`artist:"${name.replace(/"/g, "")}"`);
    const res = await fetch(`https://musicbrainz.org/ws/2/artist/?query=${q}&fmt=json&limit=1`, {
      headers: { "user-agent": UA },
      cache: "no-store",
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return [];
    const body = (await res.json()) as { artists?: { score?: number; tags?: { name: string; count: number }[] }[] };
    const top = body.artists?.[0];
    if (!top || (top.score ?? 0) < 90) return [];
    return (top.tags ?? [])
      .filter((t) => genres.has(t.name.toLowerCase()))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5)
      .map((t) => t.name.toLowerCase());
  } catch {
    return [];
  }
}

async function artistInfo(ids: string[]): Promise<Map<string, ArtistInfo>> {
  const out = new Map<string, ArtistInfo>();
  const sql = db();
  if (sql && ids.length) {
    await ensureMusicTables(sql);
    const rows = await sql`select id, name, genres, image from daily.artists where id = any(${ids})`;
    for (const r of rows)
      out.set(r.id as string, {
        id: r.id as string,
        name: r.name as string,
        genres: r.genres as string[],
        image: r.image as string | null,
      });
  }
  if (!sql) {
    // No storage: classify a handful live and keep them in memory.
    let budget = 8;
    for (const id of ids) {
      const known = memArtists.get(id);
      if (known) out.set(id, known);
      else if (budget-- > 0) out.set(id, await lookupArtist(id, "", false));
    }
  }
  return out;
}

// ---- the music page ----

const RANGE_DAYS: Record<MusicRange, number> = { today: 1, week: 7, month: 30 };

export function validTz(tz: string | null): string {
  if (!tz || tz.length > 64) return "Europe/Madrid";
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return tz;
  } catch {
    return "Europe/Madrid";
  }
}

/** Local YYYY-MM-DD and hour for an instant, in the listener's time zone. */
export function localParts(tz: string) {
  const f = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  });
  return (d: Date) => {
    const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value]));
    return { day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) % 24 };
  };
}

export function shiftDay(day: string, delta: number) {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

export async function musicData(range: MusicRange, tz: string): Promise<MusicData> {
  const sql = db();
  const parts = localParts(tz);
  const today = parts(new Date()).day;
  const firstDay = shiftDay(today, -(RANGE_DAYS[range] - 1));
  // A day of slack either side of the range; the exact cut happens below.
  const from = new Date(`${shiftDay(firstDay, -1)}T00:00:00Z`);

  let listens: Listen[];
  let since: string | null = null;
  let firstSeen = new Map<string, string>();
  let activeDays: string[] | null = null;

  const nowP = nowPlaying().catch(() => null);
  if (sql) {
    await syncListens().catch(() => 0);
    await ensureMusicTables(sql);
    const rows = await sql`
      select played_at, track_id, track, artists, album, image, ms, url
      from daily.listens where played_at >= ${from} order by played_at desc`;
    listens = rows.map((r) => ({
      at: new Date(r.played_at as string).toISOString(),
      trackId: r.track_id as string,
      track: r.track as string,
      artists: r.artists as Listen["artists"],
      album: r.album as string,
      image: r.image as string | null,
      ms: r.ms as number,
      url: r.url as string,
    }));
    const [first] = await sql`select min(played_at) as at from daily.listens`;
    since = first?.at ? new Date(first.at as string).toISOString() : null;
    const seen = await sql`
      select a->>'id' as id, min(l.played_at) as first
      from daily.listens l, jsonb_array_elements(l.artists) a
      where a->>'id' in (
        select b->>'id' from daily.listens m, jsonb_array_elements(m.artists) b where m.played_at >= ${from}
      )
      group by a->>'id'`;
    firstSeen = new Map(seen.map((r) => [r.id as string, new Date(r.first as string).toISOString()]));
    const days = await sql`
      select distinct (played_at at time zone ${tz})::date::text as day
      from daily.listens where played_at >= ${new Date(Date.now() - 400 * 86_400_000)}`;
    activeDays = days.map((r) => r.day as string);
  } else {
    listens = await recentPlays();
  }

  const inRange = listens.filter((l) => parts(new Date(l.at)).day >= firstDay);
  const ids = [...new Set(inRange.flatMap((l) => l.artists.map((a) => a.id)))];
  const info = await artistInfo(ids);
  const summary = summarize({
    range,
    listens: inRange,
    info,
    parts,
    firstDay,
    today,
    firstSeen: sql ? firstSeen : null,
    activeDays,
    since,
  });
  return { history: Boolean(sql), summary, now: await nowP };
}

type SummaryInput = {
  range: MusicRange;
  listens: Listen[];
  info: Map<string, ArtistInfo>;
  parts: (d: Date) => { day: string; hour: number };
  firstDay: string;
  today: string;
  firstSeen: Map<string, string> | null;
  activeDays: string[] | null;
  since: string | null;
};

/** All the numbers on the music page, from a list of plays. Pure. */
export function summarize(x: SummaryInput): MusicSummary {
  const min = (ms: number) => ms / 60_000;
  const hours = Array.from({ length: 24 }, () => 0);
  const dayMap = new Map<string, number>();
  const artistAgg = new Map<string, RankedArtist>();
  const trackAgg = new Map<string, RankedTrack>();
  const genreW = new Map<string, number>();
  let total = 0;
  let covered = 0;

  for (const l of x.listens) {
    const { day, hour } = x.parts(new Date(l.at));
    const m = min(l.ms);
    total += m;
    hours[hour] += m;
    dayMap.set(day, (dayMap.get(day) ?? 0) + m);

    const t = trackAgg.get(l.trackId) ?? {
      id: l.trackId,
      name: l.track,
      artists: l.artists.map((a) => a.name).join(", "),
      image: l.image,
      url: l.url,
      plays: 0,
    };
    t.plays++;
    trackAgg.set(l.trackId, t);

    // Credit each artist on the track; split the minutes for genres so a
    // track with three artists doesn't count three times.
    const share = m / Math.max(l.artists.length, 1);
    let trackCovered = false;
    for (const a of l.artists) {
      const known = x.info.get(a.id);
      const r = artistAgg.get(a.id) ?? {
        id: a.id,
        name: a.name,
        image: known?.image ?? null,
        url: `https://open.spotify.com/artist/${a.id}`,
        plays: 0,
        minutes: 0,
      };
      r.plays++;
      r.minutes += m;
      artistAgg.set(a.id, r);
      const genres = known?.genres ?? [];
      if (genres.length) {
        trackCovered = true;
        for (const g of genres) genreW.set(g, (genreW.get(g) ?? 0) + share / genres.length);
      }
    }
    if (trackCovered) covered += m;
  }

  const genreTotal = [...genreW.values()].reduce((a, b) => a + b, 0);
  const genres: GenreShare[] = [...genreW.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([genre, w]) => ({ genre, share: genreTotal ? w / genreTotal : 0 }));

  const byPlays = <T extends { plays: number }>(a: T, b: T) => b.plays - a.plays;
  const topArtists = [...artistAgg.values()].sort((a, b) => b.minutes - a.minutes || b.plays - a.plays).slice(0, 8);
  const topTracks = [...trackAgg.values()].sort(byPlays).slice(0, 8);

  const days: { day: string; minutes: number }[] = [];
  if (x.range !== "today") {
    // Start where the saved history starts, so a new log isn't mostly empty bars.
    const sinceDay = x.since ? x.parts(new Date(x.since)).day : x.firstDay;
    const start = sinceDay > x.firstDay && sinceDay <= x.today ? sinceDay : x.firstDay;
    for (let d = start; d <= x.today; d = shiftDay(d, 1)) days.push({ day: d, minutes: Math.round(dayMap.get(d) ?? 0) });
  }

  let discoveries: RankedArtist[] | null = null;
  if (x.firstSeen) {
    const start = x.firstDay;
    discoveries = [...artistAgg.values()]
      .filter((a) => {
        const first = x.firstSeen!.get(a.id);
        return first && x.parts(new Date(first)).day >= start;
      })
      .sort((a, b) => b.minutes - a.minutes)
      .slice(0, 6)
      .map((a) => ({ ...a, minutes: Math.round(a.minutes) }));
    // On the first day of history everything is "new", which says nothing.
    if (x.since && x.parts(new Date(x.since)).day >= start) discoveries = null;
  }

  let streak: number | null = null;
  if (x.activeDays) {
    const set = new Set(x.activeDays);
    let d = set.has(x.today) ? x.today : shiftDay(x.today, -1);
    streak = 0;
    while (set.has(d)) {
      streak++;
      d = shiftDay(d, -1);
    }
  }

  return {
    range: x.range,
    minutes: Math.round(total),
    plays: x.listens.length,
    artists: artistAgg.size,
    tracks: trackAgg.size,
    days,
    hours: hours.map((h) => Math.round(h)),
    topArtists: topArtists.map((a) => ({ ...a, minutes: Math.round(a.minutes) })),
    topTracks,
    genres,
    genreCoverage: total ? covered / total : 0,
    discoveries,
    recent: x.listens.slice(0, 8),
    streak,
    since: x.since,
  };
}

async function nowPlaying(): Promise<NowPlaying | null> {
  const res = await sp<{
    is_playing: boolean;
    progress_ms: number | null;
    item: SpTrack | null;
    currently_playing_type?: string;
  }>("/me/player/currently-playing");
  if (!res?.item || res.currently_playing_type !== "track") return null;
  return {
    track: res.item.name,
    artists: res.item.artists.map((a) => a.name).join(", "),
    image: bestImage(res.item.album?.images, 300),
    url: res.item.external_urls?.spotify ?? "",
    playing: res.is_playing,
    progressMs: res.progress_ms ?? 0,
    durationMs: res.item.duration_ms,
  };
}

// ---- Spotify's own top lists ----

const TERM: Record<SpotifyTerm, string> = { short: "short_term", medium: "medium_term", long: "long_term" };
const topCache = new Map<SpotifyTerm, { at: number; data: SpotifyTop }>();

function rankArtists(items: SpArtist[]): RankedArtist[] {
  return items.map((a, i) => ({
    id: a.id,
    name: a.name,
    image: bestImage(a.images, 120),
    url: a.external_urls?.spotify ?? `https://open.spotify.com/artist/${a.id}`,
    plays: items.length - i,
    minutes: 0,
  }));
}

/** Genre weights from a ranked artist list: higher-ranked artists count more. */
function genresFromRanked(items: SpArtist[]): GenreShare[] {
  const w = new Map<string, number>();
  items.forEach((a, i) => {
    const g = a.genres ?? [];
    for (const name of g) w.set(name, (w.get(name) ?? 0) + (items.length - i) / g.length);
  });
  const total = [...w.values()].reduce((a, b) => a + b, 0);
  return [...w.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([genre, v]) => ({ genre, share: total ? v / total : 0 }));
}

export async function spotifyTop(term: SpotifyTerm): Promise<SpotifyTop> {
  const hit = topCache.get(term);
  if (hit && Date.now() - hit.at < 30 * 60_000) return hit.data;
  const [artists, tracks] = await Promise.all([
    sp<{ items: SpArtist[] }>("/me/top/artists", { time_range: TERM[term], limit: "20" }),
    sp<{ items: SpTrack[] }>("/me/top/tracks", { time_range: TERM[term], limit: "10" }),
  ]);
  const a = artists?.items ?? [];
  const data: SpotifyTop = {
    term,
    artists: rankArtists(a).slice(0, 10),
    tracks: (tracks?.items ?? []).map((t, i, all) => ({
      id: t.id,
      name: t.name,
      artists: t.artists.map((x) => x.name).join(", "),
      image: bestImage(t.album?.images, 120),
      url: t.external_urls?.spotify ?? "",
      plays: all.length - i,
    })),
    genres: genresFromRanked(a),
  };
  topCache.set(term, { at: Date.now(), data });
  return data;
}

// ---- genres to try ----

type RecsDoc = { day: string; round: number; data: GenreRec[] };

/**
 * Genres next door: search Spotify for artists in your top genres, collect
 * the other genres those artists carry, and keep the ones you've never
 * played. Each comes with a few artists you haven't heard. Once a day,
 * or again when you ask for other genres.
 */
export async function genreRecs(day: string, round: number): Promise<GenreRec[]> {
  const cached = await loadDoc<RecsDoc>(RECS_DOC).catch(() => null);
  if (cached && cached.day === day && cached.round === round) return cached.data;

  const [short, medium, long] = await Promise.all([
    sp<{ items: SpArtist[] }>("/me/top/artists", { time_range: "short_term", limit: "30" }),
    sp<{ items: SpArtist[] }>("/me/top/artists", { time_range: "medium_term", limit: "30" }),
    sp<{ items: SpArtist[] }>("/me/top/artists", { time_range: "long_term", limit: "30" }),
  ]);
  const tops = [...(short?.items ?? []), ...(medium?.items ?? []), ...(long?.items ?? [])];

  // What you already know: genres and artists from your tops and history.
  const knownGenres = new Set(tops.flatMap((a) => a.genres ?? []));
  const knownArtists = new Set(tops.map((a) => a.id));
  const profile = new Map<string, number>();
  for (const g of genresFromRanked(short?.items ?? [])) profile.set(g.genre, (profile.get(g.genre) ?? 0) + g.share * 2);
  for (const g of genresFromRanked(medium?.items ?? [])) profile.set(g.genre, (profile.get(g.genre) ?? 0) + g.share);

  const sql = db();
  if (sql) {
    await ensureMusicTables(sql);
    const heard = await sql`select id, genres from daily.artists`;
    for (const r of heard) {
      knownArtists.add(r.id as string);
      for (const g of r.genres as string[]) knownGenres.add(g);
    }
    const recent = await sql`
      select g.genre, count(*)::int as n
      from daily.listens l
      cross join lateral jsonb_array_elements(l.artists) as a(elem)
      join daily.artists x on x.id = a.elem->>'id'
      cross join lateral unnest(x.genres) as g(genre)
      where l.played_at > now() - interval '30 days'
      group by g.genre order by n desc limit 10`;
    const max = Math.max(1, ...recent.map((r) => r.n as number));
    for (const r of recent) profile.set(r.genre as string, (profile.get(r.genre as string) ?? 0) + (r.n as number) / max);
  }

  const seeds = [...profile.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
  if (seeds.length === 0) return [];

  const searchArtists = async (genre: string, offset: number) => {
    const res = await sp<{ artists: { items: SpArtist[] } }>("/search", {
      q: `genre:"${genre}"`,
      type: "artist",
      limit: "10",
      offset: String(offset),
    }).catch(() => null);
    return res?.artists.items ?? [];
  };

  const score = new Map<string, { s: number; near: Set<string> }>();
  const seen = new Map<string, SpArtist>();
  for (const [seed, weight] of seeds) {
    for (const a of await searchArtists(seed, round * 10)) {
      seen.set(a.id, a);
      for (const g of a.genres ?? []) {
        if (knownGenres.has(g) || g === seed) continue;
        const e = score.get(g) ?? { s: 0, near: new Set<string>() };
        e.s += weight;
        e.near.add(seed);
        score.set(g, e);
      }
    }
  }

  const picks = [...score.entries()].sort((a, b) => b[1].near.size - a[1].near.size || b[1].s - a[1].s).slice(0, 5);
  const out: GenreRec[] = [];
  for (const [genre, e] of picks) {
    const pool = (await searchArtists(genre, 0)).filter((a) => !knownArtists.has(a.id));
    out.push({
      genre,
      near: [...e.near].slice(0, 2),
      artists: pool.slice(0, 3).map((a) => ({
        id: a.id,
        name: a.name,
        image: bestImage(a.images, 120),
        url: a.external_urls?.spotify ?? `https://open.spotify.com/artist/${a.id}`,
      })),
      searchUrl: `https://open.spotify.com/search/${encodeURIComponent(genre)}`,
    });
  }

  await saveDoc(RECS_DOC, { day, round, data: out } satisfies RecsDoc).catch(() => {});
  return out;
}
