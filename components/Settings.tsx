"use client";

import Link from "next/link";
import { useEffect, useId, useState, type FormEvent } from "react";
import { NEWS_TOPICS, ROUTE_LIMIT, type Place, type Settings as SettingsT } from "@/lib/state";
import { REGIONS } from "@/lib/regions";
import { FACT_TOPICS, WATCHLIST_TOPIC } from "@/lib/topics";
import type { Meta } from "@/lib/types";
import { newId, useAppState, useHere } from "./hooks";
import { Close } from "./Icons";

const EDITIONS: [string, string][] = [
  ["US:en", "United States (English)"],
  ["US:es-419", "United States (Español)"],
  ["MX:es-419", "México"],
  ["ES:es", "España"],
  ["AR:es-419", "Argentina"],
  ["CO:es-419", "Colombia"],
  ["CL:es-419", "Chile"],
  ["PE:es-419", "Perú"],
  ["GB:en", "United Kingdom"],
  ["CA:en", "Canada (English)"],
  ["AU:en", "Australia"],
  ["IN:en", "India (English)"],
  ["IE:en", "Ireland"],
  ["BR:pt-419", "Brasil"],
  ["PT:pt-150", "Portugal"],
  ["FR:fr", "France"],
  ["DE:de", "Deutschland"],
  ["IT:it", "Italia"],
  ["NL:nl", "Nederland"],
  ["JP:ja", "日本"],
];

type Geo = { name: string; detail: string; lat: number; lon: number };

export default function Settings() {
  const { state, meta, dispatch } = useAppState();
  const set = (patch: Partial<SettingsT>) => dispatch({ type: "settings/set", patch });
  const [pickCity, setPickCity] = useState(false);

  if (!state) {
    return (
      <main className="page page-narrow">
        <p className="empty is-loading">Loading settings…</p>
      </main>
    );
  }
  const s = state.settings;

  return (
    <main className="page page-narrow">
      <Link href="/" className="back">
        Back to today
      </Link>
      <h1 className="hello">Settings</h1>
      <p className="summary">Changes save as you go and sync to your other devices.</p>

      <section className="panel" aria-labelledby="you-h">
        <h2 id="you-h">You</h2>
        <NameField value={s.name} onSave={(name) => set({ name })} />
      </section>

      <section className="panel" id="where" aria-labelledby="wx-set-h">
        <h2 id="wx-set-h">Where you are</h2>
        <p className="field-note">Sets the weather, the local news and which way your drives point.</p>
        <fieldset className="where-opts">
          <legend className="sr-only">Location</legend>
          <label className="where-opt">
            <input
              type="radio"
              name="where"
              checked={!s.location && !pickCity}
              onChange={() => {
                setPickCity(false);
                set({ location: null });
              }}
            />
            <span>
              <strong>Follow this device</strong>
              <span>Best if you move between cities. Each phone or computer uses its own location.</span>
            </span>
          </label>
          <label className="where-opt">
            <input type="radio" name="where" checked={Boolean(s.location) || pickCity} onChange={() => setPickCity(true)} />
            <span>
              <strong>Always use one city</strong>
              <span>{s.location ? `Now: ${s.location.name}.` : "Pick it below."}</span>
            </span>
          </label>
        </fieldset>
        {!s.location && !pickCity && <DeviceStatus />}
        {(s.location || pickCity) && (
          <PlaceSearch
            onPick={(location) => {
              setPickCity(false);
              set({ location });
            }}
          />
        )}
        <p className="field-note">
          Local news comes from{" "}
          {REGIONS.map((r) => `${r.sources.map((x) => x.name).join(", ")} in ${r.name}`).join("; ")}. Anywhere else, it
          searches Google News for the town you&apos;re in.
        </p>
        <fieldset className="seg">
          <legend>Temperature</legend>
          {(["metric", "imperial"] as const).map((u) => (
            <label key={u}>
              <input type="radio" name="units" checked={s.units === u} onChange={() => set({ units: u })} />
              <span>{u === "metric" ? "°C" : "°F"}</span>
            </label>
          ))}
        </fieldset>
      </section>

      <section className="panel" aria-labelledby="news-set-h">
        <h2 id="news-set-h">Headlines</h2>
        <label className="field">
          <span>Edition</span>
          <select value={s.newsRegion} onChange={(e) => set({ newsRegion: e.target.value })}>
            {EDITIONS.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <fieldset className="topics">
          <legend>Topics (&ldquo;Near you&rdquo; shows up to 5 local stories, the rest share 4)</legend>
          {NEWS_TOPICS.map((t) => {
            const on = s.newsTopics.includes(t.id);
            return (
              <label key={t.id} className={on ? "topic is-on" : "topic"}>
                <input
                  type="checkbox"
                  checked={on}
                  onChange={() =>
                    set({ newsTopics: on ? s.newsTopics.filter((x) => x !== t.id) : [...s.newsTopics, t.id] })
                  }
                />
                {t.label}
              </label>
            );
          })}
        </fieldset>
        <FeedsField value={s.customFeeds} onSave={(customFeeds) => set({ customFeeds })} />
      </section>

      <section className="panel" id="notes" aria-labelledby="notes-set-h">
        <h2 id="notes-set-h">Field notes</h2>
        <p className="field-note">Three short notes from Wikipedia each day, drawn from these topics.</p>
        <fieldset className="topics">
          <legend className="sr-only">Topics</legend>
          {FACT_TOPICS.filter((t) => t.id !== WATCHLIST_TOPIC || meta?.wikipedia).map((t) => {
            const on = s.factTopics.includes(t.id);
            return (
              <label key={t.id} className={on ? "topic is-on" : "topic"}>
                <input
                  type="checkbox"
                  checked={on}
                  onChange={() =>
                    set({ factTopics: on ? s.factTopics.filter((x) => x !== t.id) : [...s.factTopics, t.id] })
                  }
                />
                <span aria-hidden>{t.icon}</span>&nbsp;{t.label}
              </label>
            );
          })}
        </fieldset>
      </section>

      <section className="panel" id="drives" aria-labelledby="drives-set-h">
        <h2 id="drives-set-h">Usual drives</h2>
        <p className="field-note">
          Each drive shows up on the dashboard, starting from whichever end you&apos;re closer to.{" "}
          {meta?.traffic
            ? "Live drive times are on."
            : "Tap one to open Google Maps with traffic, or add a free TomTom key for live times right on the page."}
        </p>
        {s.routes.length > 0 && (
          <ul className="habit-list">
            {s.routes.map((r) => (
              <li key={r.id}>
                <span aria-hidden>🚗</span>
                <span className="grow">
                  {r.from.name} <span aria-label="and">↔</span> {r.to.name}
                </span>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Remove ${r.name}`}
                  title="Remove"
                  onClick={() => set({ routes: s.routes.filter((x) => x.id !== r.id) })}
                >
                  <Close />
                </button>
              </li>
            ))}
          </ul>
        )}
        {s.routes.length < ROUTE_LIMIT ? (
          <RouteForm
            onAdd={(from, to) =>
              set({ routes: [...s.routes, { id: newId(), name: `${from.name} ↔ ${to.name}`.slice(0, 60), from, to }] })
            }
          />
        ) : (
          <p className="field-note">That&apos;s the most it shows. Remove one to add another.</p>
        )}
      </section>

      <section className="panel" aria-labelledby="day-h">
        <h2 id="day-h">Your waking day</h2>
        <p className="field-note">The timeline under &ldquo;Next up&rdquo; spans these hours.</p>
        <div className="row-gap">
          <label className="field">
            <span>Starts</span>
            <select value={s.dayStart} onChange={(e) => set({ dayStart: Number(e.target.value) })}>
              {Array.from({ length: 13 }, (_, h) => h + 4).filter((h) => h < s.dayEnd).map((h) => (
                <option key={h} value={h}>
                  {fmtHour(h)}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Ends</span>
            <select value={s.dayEnd} onChange={(e) => set({ dayEnd: Number(e.target.value) })}>
              {Array.from({ length: 11 }, (_, h) => h + 14).filter((h) => h > s.dayStart).map((h) => (
                <option key={h} value={h}>
                  {fmtHour(h)}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      <section className="panel" id="habits" aria-labelledby="habits-set-h">
        <h2 id="habits-set-h">Habits</h2>
        <p className="field-note">A few small ones work better than a long list.</p>
        <ul className="habit-list">
          {state.habits.map((h) => (
            <li key={h.id}>
              <span aria-hidden>{h.emoji}</span>
              <span className="grow">{h.name}</span>
              <button
                type="button"
                className="icon-btn"
                aria-label={`Remove ${h.name}`}
                title="Remove"
                onClick={() => dispatch({ type: "habit/delete", id: h.id })}
              >
                <Close />
              </button>
            </li>
          ))}
        </ul>
        <HabitForm onAdd={(name, emoji) => dispatch({ type: "habit/add", id: newId(), name, emoji })} />
      </section>

      <GoogleAccounts meta={meta} />
      <WikipediaAccount meta={meta} />
      <SpotifyAccount meta={meta} />

      <section className="panel" id="connections" aria-labelledby="conn-h">
        <h2 id="conn-h">Connections</h2>
        <p className="field-note">
          These live in your Vercel project&apos;s environment variables, so passwords never sit in the app. After changing
          one, redeploy.
        </p>
        <dl className="conns">
          <Conn ok={meta?.calendar || meta?.google.accounts.some((a) => a.calendar)} name="Calendar" var="CALENDAR_ICS_URLS">
            Signing in with Google above is easiest. Or paste any calendar&apos;s private iCal link (Google, Outlook, iCloud);
            separate several with commas.
          </Conn>
          <Conn ok={meta?.email || meta?.google.accounts.some((a) => a.gmail)} name="Gmail" var="GMAIL_USER, GMAIL_APP_PASSWORD">
            Signing in with Google above covers this. The app password works too. Either way it only reads unread message
            headers and never marks anything as read.
          </Conn>
          <Conn ok={meta?.traffic} name="Live traffic" var="TOMTOM_API_KEY">
            Free key from developer.tomtom.com (no card needed). Without it, drives open Google Maps instead.
          </Conn>
          <Conn
            ok={meta?.storage !== undefined && meta.storage !== "memory"}
            name="Sync storage"
            var={meta?.storage === "redis" ? "Upstash Redis" : "Supabase or Upstash Redis"}
          >
            {meta?.storage === "file"
              ? "Saving to a local file while running on this computer."
              : meta?.storage === "postgres"
                ? "Saving to your Postgres database (Supabase or similar)."
                : meta?.storage === "redis"
                  ? "Saving to Upstash Redis."
                  : "Add DATABASE_URL in Vercel: the connection string for Daily's own login in your Supabase project."}
          </Conn>
          <Conn ok={meta?.auth === "password"} name="Password" var="APP_PASSWORD">
            {meta?.auth === "open" ? "Not set. Fine on this computer, required once it's online." : "Protects your inbox and calendar."}
          </Conn>
        </dl>
      </section>

      {meta?.auth === "password" && (
        <form method="post" action="/api/logout">
          <button type="submit" className="btn btn-quiet">
            Sign out on this device
          </button>
        </form>
      )}
    </main>
  );
}

function GoogleAccounts({ meta }: { meta: Meta | null }) {
  const [result, setResult] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [gone, setGone] = useState<string[]>([]);
  const [origin, setOrigin] = useState("");
  useEffect(() => {
    setResult(new URLSearchParams(window.location.search).get("google"));
    setOrigin(window.location.origin);
  }, []);

  const accounts = (meta?.google.accounts ?? []).filter((a) => !gone.includes(a.email));
  const notes: Record<string, string> = {
    connected: "Signed in. Your inbox and calendars show up on the dashboard now.",
    cancelled: "Sign-in was cancelled, so nothing changed.",
    expired: "That sign-in took too long or came from another tab. Try again.",
    noaccess: "Google didn't share Gmail or Calendar. Sign in again and tick both boxes.",
    full: "That's the most accounts it holds. Disconnect one first.",
    failed: "Google didn't finish the sign-in. Try again in a minute.",
    setup: "Sign-in isn't set up yet. Follow the steps below first.",
  };

  const disconnect = async (email: string) => {
    setBusy(email);
    try {
      const res = await fetch("/api/google/disconnect", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email }),
      });
      if (res.ok) setGone((g) => [...g, email]);
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="panel" id="google" aria-labelledby="google-h">
      <h2 id="google-h">Google accounts</h2>
      {result && notes[result] && <p className={result === "connected" ? "notice is-good" : "notice"}>{notes[result]}</p>}
      {meta?.google.ready ? (
        <>
          <p className="field-note">
            Read-only access to Gmail and every calendar you show in Google Calendar. Add your work account too if it runs on
            Google.
          </p>
          {accounts.length > 0 && (
            <ul className="habit-list">
              {accounts.map((a) => (
                <li key={a.email}>
                  <span className="conn-dot is-on" aria-hidden />
                  <span className="grow account-line">
                    <strong>{a.email}</strong>
                    <span>{a.gmail && a.calendar ? "Gmail and Calendar" : a.gmail ? "Gmail only" : "Calendar only"}</span>
                  </span>
                  <button type="button" className="btn btn-quiet" disabled={busy === a.email} onClick={() => disconnect(a.email)}>
                    Disconnect
                  </button>
                </li>
              ))}
            </ul>
          )}
          {meta.storage === "memory" && (
            <p className="notice">Connect storage first (Supabase, below). Without it the sign-in is forgotten within hours.</p>
          )}
          <div className="row-gap">
            <a className="btn btn-accent" href="/api/google/connect">
              {accounts.length ? "Add another Google account" : "Sign in with Google"}
            </a>
          </div>
        </>
      ) : (
        <>
          <p className="field-note">
            One-time setup, about 10 minutes, free: you make your own private Google sign-in for this app.
          </p>
          <ol className="steps">
            <li>
              <a href="https://console.cloud.google.com/projectcreate" target="_blank" rel="noreferrer">
                Create a Google Cloud project
              </a>{" "}
              called Daily.
            </li>
            <li>
              Turn on the{" "}
              <a href="https://console.cloud.google.com/apis/library/gmail.googleapis.com" target="_blank" rel="noreferrer">
                Gmail API
              </a>{" "}
              and the{" "}
              <a href="https://console.cloud.google.com/apis/library/calendar-json.googleapis.com" target="_blank" rel="noreferrer">
                Google Calendar API
              </a>{" "}
              (press Enable on each).
            </li>
            <li>
              Open{" "}
              <a href="https://console.cloud.google.com/auth/overview" target="_blank" rel="noreferrer">
                Google Auth Platform
              </a>
              , press Get started, name it Daily, pick External, and finish.
            </li>
            <li>
              In{" "}
              <a href="https://console.cloud.google.com/auth/audience" target="_blank" rel="noreferrer">
                Audience
              </a>
              , press Publish app, so you don&apos;t have to sign in again every week.
            </li>
            <li>
              <a href="https://console.cloud.google.com/auth/clients/create" target="_blank" rel="noreferrer">
                Create an OAuth client
              </a>
              : type Web application, and under Authorized redirect URIs add <code>{origin || "https://your-app.vercel.app"}/api/google/callback</code>
            </li>
            <li>
              Copy the Client ID and Client secret into Vercel as <code>GOOGLE_CLIENT_ID</code> and{" "}
              <code>GOOGLE_CLIENT_SECRET</code>, then redeploy.
            </li>
          </ol>
          <p className="field-note">
            When you sign in, Google warns that it hasn&apos;t verified the app. It&apos;s yours, so choose Advanced, then Go to
            Daily.
          </p>
        </>
      )}
    </section>
  );
}

function SpotifyAccount({ meta }: { meta: Meta | null }) {
  const [result, setResult] = useState<string | null>(null);
  const [origin, setOrigin] = useState("");
  const [gone, setGone] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setResult(new URLSearchParams(window.location.search).get("spotify"));
    setOrigin(window.location.origin);
  }, []);
  const notes: Record<string, string> = {
    cancelled: "Spotify sign-in was cancelled, so nothing changed.",
    expired: "That sign-in took too long or came from another tab. Try again.",
    failed: "Spotify didn't finish the sign-in. Check the redirect address below matches your Spotify app exactly.",
    setup: "Spotify isn't set up yet. Follow the steps below first.",
  };
  const user = gone ? null : meta?.spotify.user;

  const disconnect = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/spotify/disconnect", { method: "POST" });
      if (res.ok) setGone(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel" id="spotify" aria-labelledby="spotify-h">
      <h2 id="spotify-h">Spotify</h2>
      {result && notes[result] && <p className="notice">{notes[result]}</p>}
      {meta?.spotify.ready ? (
        <>
          <p className="field-note">
            Read-only: what you play, your top artists and tracks. Plays are saved every 20 minutes so the history keeps
            growing past Spotify&apos;s last 50.
          </p>
          {user && (
            <ul className="habit-list">
              <li>
                <span className={meta.spotify.reconnect ? "conn-dot" : "conn-dot is-on"} aria-hidden />
                <span className="grow account-line">
                  <strong>{user}</strong>
                  <span>{meta.spotify.reconnect ? "Sign-in expired. Connect again." : "Connected"}</span>
                </span>
                <button type="button" className="btn btn-quiet" disabled={busy} onClick={disconnect}>
                  Disconnect
                </button>
              </li>
            </ul>
          )}
          <div className="row-gap">
            {(!user || meta.spotify.reconnect) && (
              <a className="btn btn-accent" href="/api/spotify/connect">
                {user ? "Connect Spotify again" : "Connect Spotify"}
              </a>
            )}
            {user && !meta.spotify.reconnect && (
              <Link className="btn btn-quiet" href="/music">
                Open music
              </Link>
            )}
          </div>
          {gone && (
            <p className="field-note">
              Disconnected here. To remove it on Spotify&apos;s side too, open{" "}
              <a href="https://www.spotify.com/account/apps/" target="_blank" rel="noreferrer">
                Manage apps
              </a>
              .
            </p>
          )}
        </>
      ) : (
        <>
          <p className="field-note">One-time setup, about 5 minutes. Spotify only allows this when your account has Premium.</p>
          <ol className="steps">
            <li>
              Open the{" "}
              <a href="https://developer.spotify.com/dashboard/create" target="_blank" rel="noreferrer">
                Spotify developer dashboard
              </a>{" "}
              and create an app called Daily.
            </li>
            <li>
              Under Redirect URIs add <code>{origin || "https://your-app.vercel.app"}/api/spotify/callback</code>, tick{" "}
              <em>Web API</em>, accept the terms and save.
            </li>
            <li>
              Copy the app&apos;s <em>Client ID</em> into Vercel as <code>SPOTIFY_CLIENT_ID</code>, then redeploy. No secret is
              needed.
            </li>
          </ol>
        </>
      )}
    </section>
  );
}

function WikipediaAccount({ meta }: { meta: Meta | null }) {
  return (
    <section className="panel" id="wikipedia" aria-labelledby="wiki-h">
      <h2 id="wiki-h">Wikipedia</h2>
      {meta?.wikipedia ? (
        <p className="field-note is-ok">
          Connected as {meta.wikipedia}. Star a field note to save it to your watchlist, and turn on &ldquo;Your
          watchlist&rdquo; above to get notes from it.
        </p>
      ) : (
        <>
          <p className="field-note">
            Link your account to save field notes to your watchlist and get notes from the articles you follow.
          </p>
          <ol className="steps">
            <li>
              Sign in to Wikipedia, then open{" "}
              <a
                href="https://meta.wikimedia.org/wiki/Special:OAuthConsumerRegistration/propose/oauth2"
                target="_blank"
                rel="noreferrer"
              >
                Propose a new OAuth 2.0 consumer
              </a>
              .
            </li>
            <li>
              Name it Daily, tick <em>This consumer is for use only by</em> your name, and under permissions tick{" "}
              <em>Basic rights</em>, <em>View your watchlist</em> and <em>Edit your watchlist</em>.
            </li>
            <li>
              Submit, copy the <em>Access token</em> it shows, and add it in Vercel as <code>WIKIPEDIA_TOKEN</code>. Then
              redeploy.
            </li>
          </ol>
        </>
      )}
    </section>
  );
}

function fmtHour(h: number) {
  const d = new Date();
  d.setHours(h % 24, 0, 0, 0);
  return h === 24 ? "Midnight" : d.toLocaleTimeString(undefined, { hour: "numeric" });
}

function Conn({ ok, name, var: v, children }: { ok?: boolean; name: string; var: string; children: React.ReactNode }) {
  return (
    <div className={ok ? "conn is-ok" : "conn"}>
      <dt>
        <span className="conn-dot" aria-hidden />
        {name}
        <span className="conn-state">{ok ? "Connected" : "Not connected"}</span>
      </dt>
      <dd>
        {children} <code>{v}</code>
      </dd>
    </div>
  );
}

function NameField({ value, onSave }: { value: string; onSave: (v: string) => void }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return (
    <label className="field">
      <span>What should the greeting call you?</span>
      <input
        value={draft}
        maxLength={40}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => draft.trim() !== value && onSave(draft.trim())}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        autoComplete="given-name"
      />
    </label>
  );
}

function PlaceSearch({ onPick }: { onPick: (p: { name: string; lat: number; lon: number }) => void }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Geo[] | null>(null);

  useEffect(() => {
    if (q.trim().length < 2) {
      setResults(null);
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/geocode?q=${encodeURIComponent(q.trim())}`, { signal: ctrl.signal });
        setResults(((await res.json()) as { results: Geo[] }).results);
      } catch {}
    }, 300);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q]);

  return (
    <div className="place">
      <label className="field">
        <span>Find your city</span>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Start typing a city" autoComplete="off" />
      </label>
      {results && (
        <ul className="place-results">
          {results.length === 0 && <li className="empty">No matches. Try the city name on its own.</li>}
          {results.map((r) => (
            <li key={`${r.lat},${r.lon}`}>
              <button
                type="button"
                onClick={() => {
                  onPick({ name: r.detail ? `${r.name}, ${r.detail}` : r.name, lat: r.lat, lon: r.lon });
                  setQ("");
                }}
              >
                <strong>{r.name}</strong> <span>{r.detail}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function DeviceStatus() {
  const { perm, locate } = useHere(true);
  if (perm === "granted") return <p className="field-note is-ok">This device is sharing its location.</p>;
  if (perm === "denied") {
    return <p className="field-note">Location is blocked for this site in the browser, so it guesses from your connection.</p>;
  }
  if (perm === "unsupported") return <p className="field-note">This browser can&apos;t share a location, so it guesses.</p>;
  return (
    <div className="row-gap">
      <button type="button" className="btn btn-accent" onClick={locate}>
        Allow location on this device
      </button>
    </div>
  );
}

function RouteForm({ onAdd }: { onAdd: (from: Place, to: Place) => void }) {
  const [from, setFrom] = useState<Place | null>(null);
  const [to, setTo] = useState<Place | null>(null);
  return (
    <div className="route-form">
      <EndPicker label="From" value={from} onChange={setFrom} placeholder="e.g. Calle Estafeta, Pamplona" />
      <EndPicker label="To" value={to} onChange={setTo} placeholder="e.g. Puerta del Sol, Madrid" />
      <div className="row-gap">
        <button
          type="button"
          className="btn btn-accent"
          disabled={!from || !to}
          onClick={() => {
            if (!from || !to) return;
            onAdd(clean(from), clean(to));
            setFrom(null);
            setTo(null);
          }}
        >
          Add drive
        </button>
      </div>
    </div>
  );
}

const clean = (p: Place): Place => ({ ...p, name: p.name.trim() || "Place" });

/** One end of a drive: search on submit (the map service asks for that), or use where you are. */
function EndPicker({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: Place | null;
  onChange: (p: Place | null) => void;
  placeholder: string;
}) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Geo[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const canLocate = typeof navigator !== "undefined" && "geolocation" in navigator;
  const inputId = useId();

  const search = async () => {
    if (q.trim().length < 2) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/geocode?kind=address&q=${encodeURIComponent(q.trim())}`);
      setResults(((await res.json()) as { results: Geo[] }).results);
    } catch {
      setResults([]);
    }
    setBusy(false);
  };

  const useHereNow = () => {
    setMsg("Asking your device…");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setMsg("");
        onChange({
          name: "Home",
          lat: Math.round(pos.coords.latitude * 1e4) / 1e4,
          lon: Math.round(pos.coords.longitude * 1e4) / 1e4,
        });
      },
      () => setMsg("Location is blocked for this site. Search for the address instead."),
      { timeout: 15_000, enableHighAccuracy: true },
    );
  };

  if (value) {
    return (
      <div className="field">
        <span>{label}</span>
        <span className="end-row">
          <input
            value={value.name}
            maxLength={60}
            aria-label={`${label}: a short name for this place`}
            onChange={(e) => onChange({ ...value, name: e.target.value })}
          />
          <button type="button" className="btn btn-quiet" onClick={() => onChange(null)}>
            Change
          </button>
        </span>
        <span className="field-note">Rename it to something short, like Home or Office.</span>
      </div>
    );
  }

  return (
    <div className="place">
      <div className="field">
        <label htmlFor={inputId}>{label}</label>
        <span className="end-row">
          <input
            id={inputId}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                search();
              }
            }}
            placeholder={placeholder}
            autoComplete="off"
            enterKeyHint="search"
          />
          <button type="button" className="btn btn-quiet" onClick={search} disabled={busy}>
            {busy ? "Searching…" : "Search"}
          </button>
        </span>
      </div>
      {canLocate && (
        <button type="button" className="link-btn end-here" onClick={useHereNow}>
          Use where I am now
        </button>
      )}
      {msg && <span className="field-note">{msg}</span>}
      {results && (
        <ul className="place-results">
          {results.length === 0 && <li className="empty">No matches. Try adding the town, like &ldquo;Gran Vía, Madrid&rdquo;.</li>}
          {results.map((r) => (
            <li key={`${r.lat},${r.lon}`}>
              <button
                type="button"
                onClick={() => {
                  onChange({ name: r.name.slice(0, 60), lat: r.lat, lon: r.lon });
                  setResults(null);
                  setQ("");
                }}
              >
                <strong>{r.name}</strong> <span>{r.detail}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function FeedsField({ value, onSave }: { value: string[]; onSave: (v: string[]) => void }) {
  const [draft, setDraft] = useState(value.join("\n"));
  const [error, setError] = useState("");
  useEffect(() => setDraft(value.join("\n")), [value]);

  const save = () => {
    const urls = draft.split(/\s+/).map((u) => u.trim()).filter(Boolean);
    const bad = urls.find((u) => !/^https?:\/\/\S+$/i.test(u));
    if (bad) return setError(`"${bad}" doesn't look like a web address.`);
    if (urls.length > 8) return setError("Up to 8 extra feeds.");
    setError("");
    if (urls.join("\n") !== value.join("\n")) onSave(urls);
  };

  return (
    <label className="field">
      <span>Extra RSS feeds (one per line, optional)</span>
      <textarea rows={3} value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={save} placeholder="https://example.com/feed.xml" />
      {error && <span className="field-error">{error}</span>}
    </label>
  );
}

function HabitForm({ onAdd }: { onAdd: (name: string, emoji: string) => void }) {
  const [name, setName] = useState("");
  const [emoji, setEmoji] = useState("✨");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onAdd(name.trim(), emoji.trim() || "✨");
    setName("");
  };
  return (
    <form className="habit-form" onSubmit={submit}>
      <input className="emoji-input" value={emoji} onChange={(e) => setEmoji(e.target.value)} aria-label="Emoji" maxLength={8} />
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder="New habit, e.g. Stretch" aria-label="Habit name" maxLength={60} />
      <button type="submit" className="btn btn-accent">
        Add
      </button>
    </form>
  );
}
