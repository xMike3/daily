"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { HEAVY_MOODS, leftovers, localDay, topFor, TOP_LIMIT } from "@/lib/state";
import type { CalEvent, Inbox as InboxT, NewsGroup, Trips, Weather } from "@/lib/types";
import { useAppState, useHere, useNow, useSource } from "./hooks";
import { bucketEvents, greeting, time, weatherLabel } from "./format";
import { NextUp } from "./NextUp";
import { CheckIn, Habits, TopThree, Todos } from "./Personal";
import { Agenda, Drives, Inbox, News, rainText, tripNote, WeatherPanel } from "./Info";
import { Focus, Gear } from "./Icons";
import { Journal } from "./Journal";
import { FieldNotes } from "./FieldNotes";
import { MusicGlance } from "./Music";

const FOCUS_KEY = "daily:focus";

export default function Dashboard() {
  const now = useNow(30_000);
  const today = localDay(new Date(now));
  const { state, meta, dispatch, offline } = useAppState();
  const dumpRef = useRef<HTMLInputElement>(null);

  const calUrl = useMemo(() => {
    const [y, m, d] = today.split("-").map(Number);
    const from = new Date(y, m - 1, d);
    const to = new Date(y, m - 1, d + 2);
    return `/api/calendar?from=${from.toISOString()}&to=${to.toISOString()}`;
  }, [today]);

  // Settings that change what the server returns are part of the URL, so
  // edits on the settings page show up without a manual refresh. Without a
  // fixed city, this device's location goes along as ?lat=&lon=.
  const s = state?.settings;
  const follow = s ? s.location === null : null;
  const { here, perm, settled, locate } = useHere(follow);
  const where = !s || !settled ? null : s.location ? `p=${s.location.lat},${s.location.lon}` : here ? `lat=${here.lat}&lon=${here.lon}` : "p=auto";
  const weatherUrl = s && where ? `/api/weather?u=${s.units}&${where}` : null;
  const newsUrl = s && where ? `/api/news?r=${s.newsRegion}&t=${s.newsTopics.join(".")}&c=${s.customFeeds.length}&${where}` : null;
  const routeKey = s?.routes.map((r) => r.id).join(".");
  const tripsUrl = s && where && routeKey ? `/api/routes?r=${routeKey}&${where}` : null;

  const cal = useSource<CalEvent[]>(calUrl, 5 * 60_000).data;
  const mail = useSource<InboxT[]>("/api/email", 5 * 60_000).data;
  const weather = useSource<Weather>(weatherUrl, 15 * 60_000).data;
  const news = useSource<NewsGroup[]>(newsUrl, 30 * 60_000).data;
  const trips = useSource<Trips>(tripsUrl, 5 * 60_000).data;

  const buckets = useMemo(() => bucketEvents(cal?.status === "ok" ? cal.data : [], now), [cal, now]);

  // Focus mode is per device and per day. A low-energy check-in turns it on
  // until you say otherwise.
  const [focusPref, setFocusPref] = useState<boolean | null>(null);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(FOCUS_KEY) ?? "null") as { day: string; on: boolean } | null;
      setFocusPref(saved?.day === today ? saved.on : null);
    } catch {
      setFocusPref(null);
    }
  }, [today]);
  const setFocus = (on: boolean) => {
    setFocusPref(on);
    try {
      localStorage.setItem(FOCUS_KEY, JSON.stringify({ day: today, on }));
    } catch {}
  };

  const checkin = state?.checkins[today] ?? {};
  const heavy = (checkin.moods ?? []).some((m) => HEAVY_MOODS.includes(m));
  const lowBattery = (checkin.energy !== undefined && checkin.energy <= 2) || heavy;
  const focus = focusPref ?? lowBattery;

  // "n" jumps to the brain dump from anywhere on the page.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key !== "n" || e.metaKey || e.ctrlKey || e.altKey) return;
      if (t.closest("input, textarea, select, [contenteditable]")) return;
      if (!dumpRef.current) return;
      e.preventDefault();
      dumpRef.current.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!state) return <Skeleton />;

  const top = topFor(state, today);
  const open = state.todos.filter((t) => !t.done && t.focus !== today).reverse();
  const doneToday = state.todos.filter((t) => t.done && t.doneDay === today && t.focus !== today);
  const name = state.settings.name;
  const dateLine = new Date(now).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
  const w = weather?.status === "ok" ? weather.data : null;

  return (
    <main className="page" data-focus={focus}>
      <header className="top">
        <div>
          <p className="date">{dateLine}</p>
          <p className="readout" aria-label="Day of the year and position">
            <span>Day {dayOfYear(now)}</span>
            {w && <span>{coords(w.lat, w.lon)}</span>}
            {w && <span>{w.approximate ? `Around ${w.place.split(",")[0]}` : w.place.split(",")[0]}</span>}
          </p>
          <h1 className="hello">
            {greeting(now)}
            {name ? `, ${name}` : ""}.
          </h1>
          <Summary
            loaded={Boolean(cal && mail && weather)}
            cal={cal?.status === "ok"}
            buckets={buckets}
            now={now}
            mail={mail?.status === "ok" ? mail.data : null}
            weather={weather?.status === "ok" ? weather.data : null}
            trips={trips?.status === "ok" ? trips.data : null}
          />
        </div>
        <nav className="top-actions" aria-label="Page">
          <button type="button" className="btn btn-quiet" aria-pressed={focus} onClick={() => setFocus(!focus)}>
            <Focus /> {focus ? "Show everything" : "Focus"}
          </button>
          <Link href="/settings" className="icon-btn icon-btn-lg" aria-label="Settings" title="Settings">
            <Gear />
          </Link>
        </nav>
      </header>

      {(offline || meta?.demo || meta?.storage === "memory") && (
        <div className="notices">
          {offline && <p className="notice">You&apos;re offline. Changes are kept and will sync when you&apos;re back.</p>}
          {meta?.demo && <p className="notice">Demo mode: the calendar and inbox show sample data.</p>}
          {meta?.storage === "memory" && (
            <p className="notice">
              Storage isn&apos;t connected, so to-dos won&apos;t sync between devices.{" "}
              <Link href="/settings#connections">Connect it</Link>
            </p>
          )}
        </div>
      )}

      {lowBattery && focus && (
        <div className="battery-note" role="status">
          <span>
            {heavy ? "Heavy day. Go easy: focus mode" : "Low-battery day, so focus mode"} is on, with just what&apos;s next and
            your top 3.
          </span>
          <button type="button" className="link-btn" onClick={() => setFocus(false)}>
            Show everything
          </button>
        </div>
      )}

      <div className="board">
        <div className="col col-do">
          <NextUp
            cal={cal}
            today={buckets.today}
            tomorrow={buckets.tomorrow}
            now={now}
            startHour={state.settings.dayStart}
            endHour={state.settings.dayEnd}
          />
          <CheckIn value={checkin} today={today} dispatch={dispatch} />
          <TopThree items={top} leftovers={leftovers(state, today)} today={today} dispatch={dispatch} />
          <Todos
            open={open}
            doneToday={doneToday}
            today={today}
            topFull={top.length >= TOP_LIMIT}
            dispatch={dispatch}
            inputRef={dumpRef}
          />
          <Habits state={state} today={today} dispatch={dispatch} />
          <Journal today={today} />
        </div>
        <div className="col col-know">
          <WeatherPanel weather={weather} now={now} perm={follow ? perm : undefined} onLocate={locate} />
          <Drives trips={trips} />
          <Agenda
            cal={cal}
            today={buckets.today}
            todayAllDay={buckets.todayAllDay}
            tomorrow={buckets.tomorrow}
            tomorrowAllDay={buckets.tomorrowAllDay}
            now={now}
          />
          <Inbox mail={mail} now={now} />
          {(meta?.spotify.ready || meta?.demo) && <MusicGlance />}
          <News news={news} now={now} />
          <FieldNotes today={today} topics={state.settings.factTopics} />
        </div>
      </div>
    </main>
  );
}

function Summary({
  loaded,
  cal,
  buckets,
  now,
  mail,
  weather,
  trips,
}: {
  loaded: boolean;
  cal: boolean;
  buckets: ReturnType<typeof bucketEvents>;
  now: number;
  mail: InboxT[] | null;
  weather: Weather | null;
  trips: Trips | null;
}) {
  const parts: string[] = [];
  if (cal) {
    const left = buckets.today.filter((e) => +new Date(e.end) > now);
    if (buckets.today.length === 0) parts.push("Your calendar is clear today.");
    else if (left.length === 0) parts.push("That's everything on your calendar for today.");
    else {
      const next = left.find((e) => +new Date(e.start) > now);
      parts.push(
        `${left.length} ${left.length === 1 ? "thing" : "things"} left on your calendar${next ? `, next at ${time(next.start)}` : ""}.`,
      );
    }
  }
  if (mail) {
    const unread = mail.reduce((n, i) => n + i.unread, 0);
    parts.push(unread === 0 ? "Inbox is clear." : `${unread.toLocaleString()} unread ${unread === 1 ? "email" : "emails"}.`);
  }
  if (weather) {
    const sky = `${weather.now.temp}° and ${weatherLabel(weather.now.code, weather.now.isDay).label.toLowerCase()}.`;
    const rain = rainText(weather, now);
    parts.push(rain.alert ? `${sky} ${rain.text.replace(/ Take an umbrella\.$/, "")}` : sky);
  }
  // Only mention a drive when it's worth changing plans for.
  const jam = trips?.trips.find((t) => tripNote(t, trips.live).slower >= 10);
  if (jam?.live) parts.push(`${jam.from} to ${jam.to} is ${tripNote(jam, true).slower} min slower than usual.`);
  if (parts.length === 0) {
    return loaded ? (
      <p className="summary">
        Connect your calendar, inbox and city in <Link href="/settings">Settings</Link>, and this line sums up your day.
      </p>
    ) : (
      <p className="summary is-loading">Getting your day together…</p>
    );
  }
  return <p className="summary">{parts.join(" ")}</p>;
}

function dayOfYear(now: number) {
  const d = new Date(now);
  return Math.round((+new Date(d.getFullYear(), d.getMonth(), d.getDate()) - +new Date(d.getFullYear(), 0, 1)) / 86_400_000) + 1;
}

/** 42.81, -1.64 → 42°49′N 1°38′W, the way a ship's log writes it. */
function coords(lat: number, lon: number) {
  const dm = (v: number) => {
    const abs = Math.abs(v);
    const deg = Math.floor(abs);
    return `${deg}°${String(Math.round((abs - deg) * 60)).padStart(2, "0")}′`;
  };
  return `${dm(lat)}${lat >= 0 ? "N" : "S"} ${dm(lon)}${lon >= 0 ? "E" : "W"}`;
}

function Skeleton() {
  return (
    <main className="page" aria-busy="true">
      <header className="top">
        <div>
          <p className="date">&nbsp;</p>
          <h1 className="hello">Getting your day together…</h1>
        </div>
      </header>
      <div className="board">
        <div className="col">
          <div className="hero s-next skeleton-hero" />
        </div>
      </div>
    </main>
  );
}
