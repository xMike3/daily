"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { localDay } from "@/lib/state";
import type {
  GenreRec,
  GenreShare,
  Listen,
  MusicData,
  MusicRange,
  NowPlaying,
  RankedArtist,
  RankedTrack,
  SpotifyTerm,
  SpotifyTop,
} from "@/lib/types";
import { useSource } from "./hooks";
import { ago } from "./format";

const RANGES: { id: MusicRange; label: string; word: string }[] = [
  { id: "today", label: "Today", word: "today" },
  { id: "week", label: "7 days", word: "in the last 7 days" },
  { id: "month", label: "30 days", word: "in the last 30 days" },
];

const TERMS: { id: SpotifyTerm; label: string }[] = [
  { id: "short", label: "4 weeks" },
  { id: "medium", label: "6 months" },
  { id: "long", label: "All time" },
];

function useTz() {
  const [tz, setTz] = useState<string | null>(null);
  useEffect(() => setTz(Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Madrid"), []);
  return tz;
}

export default function MusicPage() {
  const tz = useTz();
  const [range, setRange] = useState<MusicRange>("week");
  const [justConnected, setJustConnected] = useState(false);
  useEffect(() => setJustConnected(new URLSearchParams(window.location.search).get("spotify") === "connected"), []);

  const { data } = useSource<MusicData>(tz ? `/api/music?range=${range}&tz=${encodeURIComponent(tz)}` : null, 60_000);
  const music = data?.status === "ok" ? data.data : null;
  const s = music?.summary;
  const word = RANGES.find((r) => r.id === range)!.word;

  return (
    <main className="page music">
      <Link href="/" className="back">
        Back to today
      </Link>
      <header className="music-head">
        <h1 className="hello">Music</h1>
        <p className="summary">
          {!data ? "Tuning in…" : data.status !== "ok" ? data.message : s ? summaryLine(s, word) : ""}
          {data?.status === "setup" && (
            <>
              {" "}
              <Link href="/settings#spotify">Open Settings</Link>
            </>
          )}
        </p>
        <div className="range-tabs" role="group" aria-label="Time range">
          {RANGES.map((r) => (
            <button
              key={r.id}
              type="button"
              className="btn btn-quiet"
              aria-pressed={range === r.id}
              onClick={() => setRange(r.id)}
            >
              {r.label}
            </button>
          ))}
        </div>
      </header>

      {justConnected && <p className="notice is-good">Spotify is connected. Plays are saved from now on, every 20 minutes.</p>}
      {music && !music.history && (
        <p className="notice">
          Only your last 50 plays are visible until storage is connected. <Link href="/settings#connections">Connect it</Link>
        </p>
      )}

      {music && s && (
        <>
          <section className="hero music-hero" aria-label="Listening at a glance">
            <ListenClock hours={s.hours} />
            <div className="music-hero-side">
              <NowCard now={music.now} last={s.recent[0]} />
              <p className="readout music-readout">
                {s.plays > 0 && (
                  <>
                    <span>{fmtMinutes(s.minutes)}</span>
                    <span>
                      {s.plays} {s.plays === 1 ? "play" : "plays"}
                    </span>
                    <span>
                      {s.artists} {s.artists === 1 ? "artist" : "artists"}
                    </span>
                  </>
                )}
                {s.streak !== null && s.streak > 1 && <span>{s.streak} days in a row</span>}
              </p>
              <p className="music-peak">{peakLine(s.hours)}</p>
            </div>
          </section>

          {s.days.length > 0 && <DayBars days={s.days} />}

          {s.plays > 0 && (
            <div className="music-grid">
              <section className="panel" aria-labelledby="genres-h">
                <h2 id="genres-h">
                  Genres
                  {s.genres.length > 0 && s.genreCoverage < 0.95 && (
                    <span className="aside">Known for {Math.round(s.genreCoverage * 100)}% of it</span>
                  )}
                </h2>
                {s.genres.length ? (
                  <GenreList genres={s.genres} />
                ) : (
                  <p className="empty">Genres show up once a few plays are in.</p>
                )}
              </section>

              <section className="panel" aria-labelledby="artists-h">
                <h2 id="artists-h">Artists</h2>
                {s.topArtists.length ? (
                  <ArtistList artists={s.topArtists} unit="minutes" />
                ) : (
                  <p className="empty">No plays yet {word}.</p>
                )}
              </section>

              <section className="panel" aria-labelledby="tracks-h">
                <h2 id="tracks-h">Most played</h2>
                {s.topTracks.length ? (
                  <TrackList tracks={s.topTracks} unit="plays" />
                ) : (
                  <p className="empty">No plays yet {word}.</p>
                )}
              </section>

              {s.discoveries && (
                <section className="panel" aria-labelledby="new-h">
                  <h2 id="new-h">New to you</h2>
                  {s.discoveries.length ? (
                    <ArtistList artists={s.discoveries} unit="minutes" />
                  ) : (
                    <p className="empty">No first-time artists {word}.</p>
                  )}
                </section>
              )}
            </div>
          )}

          <GenreRecs />
          <SpotifyView />
        </>
      )}
    </main>
  );
}

/** The dashboard panel: what's playing, and today in one line. */
export function MusicGlance() {
  const tz = useTz();
  const { data } = useSource<MusicData>(tz ? `/api/music?range=today&tz=${encodeURIComponent(tz)}` : null, 2 * 60_000);
  const music = data?.status === "ok" ? data.data : null;
  const s = music?.summary;
  return (
    <section className="panel s-music optional" aria-labelledby="music-h">
      <h2 id="music-h">
        Music
        {music && (
          <Link href="/music" className="aside">
            Your listening
          </Link>
        )}
      </h2>
      {!data ? (
        <p className="empty is-loading">Tuning in…</p>
      ) : data.status !== "ok" ? (
        <p className="empty">
          {data.message} {data.status === "setup" && <Link href="/settings#spotify">Set it up</Link>}
        </p>
      ) : (
        <>
          <NowCard now={music!.now} last={s!.recent[0]} compact />
          {s!.minutes > 0 ? (
            <p className="music-glance-line">{summaryLine(s!, "today")}</p>
          ) : (
            !music!.now && <p className="music-glance-line">Nothing played yet today.</p>
          )}
        </>
      )}
    </section>
  );
}

function summaryLine(s: MusicData["summary"], word: string) {
  if (s.plays === 0) return `No plays ${word} yet.`;
  const genre = s.genres[0]?.genre;
  return `${fmtMinutes(s.minutes)} ${word}${genre ? `, mostly ${genre}` : ""}.`;
}

function fmtMinutes(m: number) {
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest ? `${h} h ${rest} min` : `${h} h`;
}

function peakLine(hours: number[]) {
  const max = Math.max(...hours);
  if (max === 0) return "";
  const h = hours.indexOf(max);
  return `Most listening around ${String(h).padStart(2, "0")}:00.`;
}

function NowCard({ now, last, compact }: { now: NowPlaying | null; last?: Listen; compact?: boolean }) {
  const item = now
    ? { title: now.track, by: now.artists, image: now.image, url: now.url, note: now.playing ? "Playing now" : "Paused" }
    : last
      ? {
          title: last.track,
          by: last.artists.map((a) => a.name).join(", "),
          image: last.image,
          url: last.url,
          note: `Played ${ago(last.at, Date.now())}`,
        }
      : null;
  if (!item) return <p className="empty">Nothing played yet.</p>;
  return (
    <a className={compact ? "now-card is-compact" : "now-card"} href={item.url} target="_blank" rel="noreferrer">
      {item.image ? <img src={item.image} alt="" className="now-art" /> : <span className="now-art" aria-hidden />}
      <span className="now-text">
        <span className={now?.playing ? "now-note is-live" : "now-note"}>{item.note}</span>
        <span className="now-title">{item.title}</span>
        <span className="now-by">{item.by}</span>
      </span>
    </a>
  );
}

/** 24 hours as a dial: each wedge reaches out as far as you listened in that hour. */
function ListenClock({ hours }: { hours: number[] }) {
  const max = Math.max(1, ...hours);
  const inner = 30;
  const outer = 100;
  const peak = hours.indexOf(Math.max(...hours));
  const polar = (r: number, deg: number) => {
    const a = ((deg - 90) * Math.PI) / 180;
    return [r * Math.cos(a), r * Math.sin(a)] as const;
  };
  const wedge = (h: number, r: number) => {
    const a0 = h * 15 + 1.2;
    const a1 = (h + 1) * 15 - 1.2;
    const [x0, y0] = polar(inner, a0);
    const [x1, y1] = polar(r, a0);
    const [x2, y2] = polar(r, a1);
    const [x3, y3] = polar(inner, a1);
    return `M${x0},${y0} L${x1},${y1} A${r},${r} 0 0 1 ${x2},${y2} L${x3},${y3} A${inner},${inner} 0 0 0 ${x0},${y0} Z`;
  };
  const label = hours.some((h) => h > 0) ? `Listening by hour of the day. ${peakLine(hours)}` : "No listening yet in this range.";
  return (
    <svg className="listen-clock" viewBox="-124 -124 248 248" role="img" aria-label={label}>
      <circle r={outer} className="lc-ring" />
      <circle r={(inner + outer) / 2} className="lc-ring is-faint" />
      <circle r={inner} className="lc-ring" />
      {Array.from({ length: 24 }, (_, h) => {
        const [x0, y0] = polar(outer, h * 15);
        const [x1, y1] = polar(outer + (h % 6 === 0 ? 9 : 4), h * 15);
        return <line key={h} x1={x0} y1={y0} x2={x1} y2={y1} className="lc-tick" />;
      })}
      {hours.map((m, h) =>
        m > 0 ? (
          <path
            key={h}
            d={wedge(h, inner + ((outer - inner) * m) / max)}
            className={h === peak ? "lc-wedge is-peak" : "lc-wedge"}
          />
        ) : null,
      )}
      {[0, 6, 12, 18].map((h) => {
        const [x, y] = polar(outer + 17, h * 15);
        return (
          <text key={h} x={x} y={y} className="lc-label" textAnchor="middle" dominantBaseline="central">
            {String(h).padStart(2, "0")}
          </text>
        );
      })}
    </svg>
  );
}

function DayBars({ days }: { days: { day: string; minutes: number }[] }) {
  const max = Math.max(1, ...days.map((d) => d.minutes));
  const month = days.length > 10;
  const total = days.reduce((n, d) => n + d.minutes, 0);
  const avg = Math.round(total / days.length);
  return (
    <section className="panel" aria-labelledby="days-h">
      <h2 id="days-h">
        Day by day
        <span className="aside">About {fmtMinutes(avg)} a day</span>
      </h2>
      <ol className={month ? "day-bars is-month" : "day-bars"}>
        {days.map((d, i) => {
          const date = new Date(`${d.day}T12:00:00`);
          const label = month
            ? i % 5 === 0 || i === days.length - 1
              ? String(date.getDate())
              : ""
            : date.toLocaleDateString(undefined, { weekday: "short" });
          return (
            <li
              key={d.day}
              title={`${date.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}: ${fmtMinutes(d.minutes)}`}
            >
              <span className="day-track">
                <span className="day-bar" style={{ height: `${Math.max(d.minutes ? 4 : 0, (d.minutes / max) * 100)}%` }} />
              </span>
              <span className="day-label" aria-hidden={!label}>
                {label}
              </span>
              <span className="sr-only">
                {date.toLocaleDateString(undefined, { weekday: "long", day: "numeric" })}: {fmtMinutes(d.minutes)}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function GenreList({ genres }: { genres: GenreShare[] }) {
  const max = Math.max(...genres.map((g) => g.share));
  return (
    <ol className="genre-list">
      {genres.slice(0, 8).map((g) => (
        <li key={g.genre}>
          <span className="genre-name">{g.genre}</span>
          <span className="genre-pct">{Math.max(1, Math.round(g.share * 100))}%</span>
          <span className="genre-bar" style={{ width: `${(g.share / max) * 100}%` }} aria-hidden />
        </li>
      ))}
    </ol>
  );
}

function ArtistList({ artists, unit }: { artists: RankedArtist[]; unit: "minutes" | "rank" }) {
  return (
    <ol className="rank-list">
      {artists.map((a) => (
        <li key={a.id}>
          <a href={a.url} target="_blank" rel="noreferrer" className="rank-row">
            {a.image ? (
              <img src={a.image} alt="" className="rank-img is-round" loading="lazy" />
            ) : (
              <span className="rank-img is-round" aria-hidden />
            )}
            <span className="rank-name">{a.name}</span>
            {unit === "minutes" && <span className="rank-num">{fmtMinutes(a.minutes)}</span>}
          </a>
        </li>
      ))}
    </ol>
  );
}

function TrackList({ tracks, unit }: { tracks: RankedTrack[]; unit: "plays" | "rank" }) {
  return (
    <ol className="rank-list">
      {tracks.map((t) => (
        <li key={t.id}>
          <a href={t.url} target="_blank" rel="noreferrer" className="rank-row">
            {t.image ? (
              <img src={t.image} alt="" className="rank-img" loading="lazy" />
            ) : (
              <span className="rank-img" aria-hidden />
            )}
            <span className="rank-name">
              {t.name}
              <span className="rank-sub">{t.artists}</span>
            </span>
            {unit === "plays" && <span className="rank-num">{t.plays}×</span>}
          </a>
        </li>
      ))}
    </ol>
  );
}

/** Genres next to yours that you've never played, each with artists to start with. */
function GenreRecs() {
  const day = localDay();
  const [round, setRound] = useState(0);
  const { data } = useSource<GenreRec[]>(`/api/music/recs?day=${day}&round=${round}`, 6 * 3_600_000);
  const recs = data?.status === "ok" ? data.data : null;
  return (
    <section className="section" aria-labelledby="recs-h">
      <h2 id="recs-h">
        Genres to try
        <span className="aside">Next to what you play</span>
      </h2>
      {!data ? (
        <p className="empty is-loading">Looking around your genres…</p>
      ) : !recs ? (
        <p className="empty">{data.status !== "ok" ? data.message : ""}</p>
      ) : recs.length === 0 ? (
        <p className="empty">Not enough genre data yet. Suggestions appear after a few days of listening.</p>
      ) : (
        <>
          <ul className="rec-grid">
            {recs.map((r) => (
              <li key={r.genre} className="panel rec">
                <a className="rec-genre" href={r.searchUrl} target="_blank" rel="noreferrer">
                  {r.genre}
                </a>
                {r.near.length > 0 && <p className="rec-near">Next to {r.near.join(" and ")}</p>}
                {r.artists.length > 0 && (
                  <ul className="rec-artists">
                    {r.artists.map((a) => (
                      <li key={a.id}>
                        <a href={a.url} target="_blank" rel="noreferrer">
                          {a.image ? (
                            <img src={a.image} alt="" className="rank-img is-round" loading="lazy" />
                          ) : (
                            <span className="rank-img is-round" aria-hidden />
                          )}
                          <span>{a.name}</span>
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
          <button type="button" className="btn btn-quiet facts-more" onClick={() => setRound((n) => n + 1)}>
            Show other genres
          </button>
        </>
      )}
    </section>
  );
}

/** Spotify's own long-view rankings, which reach back before this app started saving. */
function SpotifyView() {
  const [term, setTerm] = useState<SpotifyTerm>("short");
  const { data } = useSource<SpotifyTop>(`/api/music/top?term=${term}`, 3_600_000);
  const top = data?.status === "ok" ? data.data : null;
  const genres = useMemo(() => top?.genres.slice(0, 6) ?? [], [top]);
  return (
    <section className="section" aria-labelledby="sv-h">
      <h2 id="sv-h">Your Spotify top</h2>
      <div className="range-tabs" role="group" aria-label="Spotify time range">
        {TERMS.map((t) => (
          <button key={t.id} type="button" className="btn btn-quiet" aria-pressed={term === t.id} onClick={() => setTerm(t.id)}>
            {t.label}
          </button>
        ))}
      </div>
      {!data ? (
        <p className="empty is-loading">Asking Spotify…</p>
      ) : !top ? (
        <p className="empty">{data.status !== "ok" ? data.message : ""}</p>
      ) : (
        <div className="music-grid">
          <div className="panel">
            <h3 className="panel-sub">Artists</h3>
            <ArtistList artists={top.artists} unit="rank" />
          </div>
          <div className="panel">
            <h3 className="panel-sub">Tracks</h3>
            <TrackList tracks={top.tracks} unit="rank" />
          </div>
          {genres.length > 0 && (
            <div className="panel">
              <h3 className="panel-sub">Genres</h3>
              <GenreList genres={genres} />
            </div>
          )}
        </div>
      )}
    </section>
  );
}
