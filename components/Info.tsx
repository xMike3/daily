"use client";

import Link from "next/link";
import type { CalEvent, Inbox as InboxT, NewsGroup, Source, Trips, Weather as WeatherT } from "@/lib/types";
import type { LocPermission } from "./hooks";
import { ago, hour, mailWhen, time, until, weatherLabel, when } from "./format";

function Status({ source, what }: { source: Source<unknown> | null; what: string }) {
  if (!source) return <p className="empty is-loading">Loading {what}…</p>;
  if (source.status === "setup") {
    return (
      <p className="empty">
        {source.message} <Link href="/settings#connections">Set it up</Link>
      </p>
    );
  }
  if (source.status === "error") return <p className="empty">{source.message}</p>;
  return null;
}

// ---------- Calendar ----------

export function Agenda({
  cal,
  today,
  todayAllDay,
  tomorrow,
  tomorrowAllDay,
  now,
}: {
  cal: Source<CalEvent[]> | null;
  today: CalEvent[];
  todayAllDay: CalEvent[];
  tomorrow: CalEvent[];
  tomorrowAllDay: CalEvent[];
  now: number;
}) {
  return (
    <section className="panel s-cal optional" aria-labelledby="cal-h">
      <h2 id="cal-h">
        Today
        {cal?.status === "ok" && today.length > 0 && (
          <span className="aside">
            {today.length} {today.length === 1 ? "event" : "events"}
          </span>
        )}
      </h2>
      {cal?.status !== "ok" ? (
        <Status source={cal} what="your calendar" />
      ) : (
        <>
          {todayAllDay.length > 0 && (
            <ul className="tags" aria-label="All day">
              {todayAllDay.map((e) => (
                <li key={e.id} className="tag">
                  {e.title}
                </li>
              ))}
            </ul>
          )}
          {today.length === 0 ? (
            <p className="empty">Nothing scheduled. The day is yours.</p>
          ) : (
            <ol className="events">
              {today.map((e) => {
                const s = +new Date(e.start);
                const end = +new Date(e.end);
                const state = end <= now ? "is-past" : s <= now ? "is-now" : "";
                return (
                  <li key={e.id} className={`event ${state}`}>
                    <span className="event-time">{time(e.start)}</span>
                    <span className="event-body">
                      <span className="event-title">{e.title}</span>
                      {(e.location || state === "is-now") && (
                        <span className="event-meta">
                          {state === "is-now" ? `Now, until ${time(e.end)}` : null}
                          {state === "is-now" && e.location ? ". " : null}
                          {e.location}
                        </span>
                      )}
                    </span>
                  </li>
                );
              })}
            </ol>
          )}
          <p className="tomorrow">
            <strong>Tomorrow:</strong>{" "}
            {tomorrow.length === 0 && tomorrowAllDay.length === 0
              ? "nothing scheduled yet."
              : [
                  tomorrowAllDay.length > 0 ? tomorrowAllDay.map((e) => e.title).join(", ") : null,
                  tomorrow.length > 0
                    ? `${tomorrow.length} ${tomorrow.length === 1 ? "event" : "events"}, first is ${tomorrow[0].title} at ${time(tomorrow[0].start)}`
                    : null,
                ]
                  .filter(Boolean)
                  .join(". ") + "."}
          </p>
        </>
      )}
    </section>
  );
}

// ---------- Inbox ----------

export function Inbox({ mail, now }: { mail: Source<InboxT[]> | null; now: number }) {
  const inboxes = mail?.status === "ok" ? mail.data : null;
  const total = inboxes?.reduce((n, i) => n + i.unread, 0) ?? 0;
  return (
    <section className="panel s-mail optional" aria-labelledby="mail-h">
      <h2 id="mail-h">
        Inbox
        {inboxes && <span className="aside">{total === 0 ? "All read" : `${total.toLocaleString()} unread`}</span>}
      </h2>
      {!inboxes ? (
        <Status source={mail} what="your inbox" />
      ) : (
        inboxes.map((box) => <Mailbox key={box.account} box={box} now={now} titled={inboxes.length > 1} />)
      )}
    </section>
  );
}

function Mailbox({ box, now, titled }: { box: InboxT; now: number; titled: boolean }) {
  return (
    <div className="mail-group">
      {titled && (
        <h3>
          {box.account}
          {!box.error && <span>{box.unread === 0 ? "all read" : `${box.unread.toLocaleString()} unread`}</span>}
        </h3>
      )}
      {box.error ? (
        <p className="empty">
          {box.error} {/Settings/.test(box.error) && <Link href="/settings#connections">Open Settings</Link>}
        </p>
      ) : box.items.length === 0 ? (
        <p className="empty">Nothing unread in the main inbox.</p>
      ) : (
        <>
          <ul className="mails">
            {box.items.map((m) => {
              const inner = (
                <>
                  <span className="mail-top">
                    <span className="mail-from">
                      {m.important && <span className="mail-flag" title="Gmail marked this important" aria-label="Important" />}
                      {m.from}
                    </span>
                    <span className="mail-when">{mailWhen(m.date, now)}</span>
                  </span>
                  <span className="mail-subject">{m.subject}</span>
                </>
              );
              return (
                <li key={m.id}>
                  {m.url ? (
                    <a className="mail" href={m.url} target="_blank" rel="noreferrer">
                      {inner}
                    </a>
                  ) : (
                    <div className="mail">{inner}</div>
                  )}
                </li>
              );
            })}
          </ul>
          {box.webUrl && box.unread > box.items.length && (
            <a className="more" href={box.webUrl} target="_blank" rel="noreferrer">
              See all {box.unread.toLocaleString()} in Gmail
            </a>
          )}
        </>
      )}
    </div>
  );
}

// ---------- Weather ----------

function nudgeText(n: WeatherT["nudges"][number], now: number): { icon: string; text: string } {
  const at = n.at ? when(n.at, now) : "";
  switch (n.kind) {
    case "storm":
      return { icon: "⛈️", text: at ? `Storms possible around ${at}.` : "There's a storm right now." };
    case "snow":
      return { icon: "🧣", text: `Snow around ${at}. Leave extra travel time.` };
    case "cold":
      return { icon: "🧥", text: "Chilly today. Bring a jacket." };
    case "hot":
      return { icon: "💧", text: "Hot one today. Carry water." };
    case "uv":
      return { icon: "🧴", text: "Strong sun at midday. Sunscreen helps." };
  }
}

/** Answers "will it rain?" in one line, every time, even when the answer is no. */
export function rainText(w: WeatherT, now: number): { text: string; alert: boolean } {
  const r = w.rain;
  if (r.kind === "now") {
    const verb = r.snow ? "Snowing" : "Raining";
    return {
      text: r.until
        ? `${verb} now, easing around ${when(r.until, now)}.`
        : `${verb} now, on and off ${w.ahead === "today" ? "for the rest of the day" : "into tomorrow"}.`,
      alert: true,
    };
  }
  if (r.kind === "later") {
    return r.likely
      ? { text: `${r.snow ? "Snow" : "Rain"} likely around ${when(r.at, now)} (${r.chance}%). Take an umbrella.`, alert: true }
      : { text: `Small chance around ${when(r.at, now)} (${r.chance}%).`, alert: false };
  }
  return { text: w.ahead === "today" ? "None expected today." : "None expected tonight or tomorrow.", alert: false };
}

/** Answers "will it be windy?" the same way. */
export function windText(w: WeatherT, now: number): { text: string; alert: boolean } {
  const { level, gust, unit, at, from } = w.wind;
  const dir = from ? ` from the ${from}` : "";
  const gusts = `gusts up to ${gust} ${unit}`;
  const around = at ? ` around ${when(at, now)}` : "";
  switch (level) {
    case "light":
      return { text: w.ahead === "today" ? "Light today." : "Light through tomorrow.", alert: false };
    case "breezy":
      return { text: `Breezy${dir}, ${gusts}.`, alert: false };
    case "windy":
      return { text: `Windy${dir}, ${gusts}${around}.`, alert: true };
    case "strong":
      return { text: `Strong wind${dir}, ${gusts}${around}. Take care on the road.`, alert: true };
  }
}

export function WeatherPanel({
  weather,
  now,
  perm,
  onLocate,
}: {
  weather: Source<WeatherT> | null;
  now: number;
  /** Only passed when following this device's location. */
  perm?: LocPermission;
  onLocate?: () => void;
}) {
  const w = weather?.status === "ok" ? weather.data : null;
  if (!w) {
    return (
      <section className="panel s-weather optional" aria-labelledby="wx-h">
        <h2 id="wx-h">Weather</h2>
        <Status source={weather} what="the weather" />
      </section>
    );
  }
  const current = weatherLabel(w.now.code, w.now.isDay);
  const strip = w.hours.filter((_, i) => i > 0 && i % 3 === 0).slice(0, 4);
  const answers = [
    { key: "rain", icon: "☂️", label: "Rain", ...rainText(w, now) },
    { key: "wind", icon: "💨", label: "Wind", ...windText(w, now) },
  ];

  return (
    <section className="panel s-weather optional" aria-labelledby="wx-h">
      <h2 id="wx-h">
        Weather
        <span className="aside">
          {w.approximate ? "Around " : ""}
          {w.place.split(",")[0]}
        </span>
      </h2>
      <div className="wx-now">
        <span className="wx-icon" aria-hidden>
          {current.icon}
        </span>
        <span className="wx-temp">{w.now.temp}°</span>
        <span className="wx-desc">
          <span>{current.label}</span>
          <span className="wx-sub">
            High {w.today.high}°, low {w.today.low}°
            {Math.abs(w.now.feels - w.now.temp) >= 3 ? `. Feels like ${w.now.feels}°` : ""}
          </span>
        </span>
      </div>
      <dl className="wx-answers">
        {answers.map((a) => (
          <div key={a.key} className={a.alert ? "wx-answer is-alert" : "wx-answer"}>
            <dt>
              <span aria-hidden>{a.icon}</span> {a.label}
            </dt>
            <dd>{a.text}</dd>
          </div>
        ))}
      </dl>
      {w.nudges.length > 0 && (
        <ul className="nudges">
          {w.nudges.map((n) => {
            const { icon, text } = nudgeText(n, now);
            return (
              <li key={n.kind}>
                <span aria-hidden>{icon}</span> {text}
              </li>
            );
          })}
        </ul>
      )}
      <ol className="wx-hours" aria-label="Next few hours">
        {strip.map((h) => {
          const l = weatherLabel(h.code, h.isDay);
          return (
            <li key={h.time}>
              <span className="wx-h-time">{hour(new Date(h.time))}</span>
              <span className="wx-h-icon" role="img" aria-label={l.label}>
                {l.icon}
              </span>
              <span className="wx-h-temp">{h.temp}°</span>
              <span className="wx-h-rain">{h.rain >= 20 ? `${h.rain}%` : ""}</span>
            </li>
          );
        })}
      </ol>
      {w.approximate && perm === "prompt" && onLocate && (
        <p className="wx-loc">
          This is a guess from your connection.{" "}
          <button type="button" className="link-btn" onClick={onLocate}>
            Use my location
          </button>
        </p>
      )}
      {w.approximate && perm === "denied" && (
        <p className="wx-loc">
          Location is blocked for this site, so this is a guess. <Link href="/settings#where">Pick a city</Link>
        </p>
      )}
    </section>
  );
}

// ---------- Drives ----------

export function tripNote(t: Trips["trips"][number], live: boolean): { note: string; slower: number } {
  const l = t.live;
  if (!l) {
    return { note: live ? "No live time right now. Open the map for traffic." : "Opens Google Maps with live traffic.", slower: 0 };
  }
  const slower = l.usual !== undefined ? l.minutes - l.usual : 0;
  const pace =
    slower >= 10
      ? `${slower} min slower than usual${l.issues.length ? `: ${l.issues.join(", ")}` : ""}.`
      : slower <= -5
        ? "Quicker than usual."
        : "Traffic is normal.";
  return { note: `${pace} Leave now, arrive ${time(l.arrive)}.`, slower };
}

export function Drives({ trips }: { trips: Source<Trips> | null }) {
  if (trips?.status !== "ok" || trips.data.trips.length === 0) return null;
  const { live, error } = trips.data;
  return (
    <section className="panel s-drives optional" aria-labelledby="drive-h">
      <h2 id="drive-h">
        Drives
        <span className="aside">{live ? "Live traffic" : "Tap for traffic"}</span>
      </h2>
      <ul className="trips">
        {trips.data.trips.map((t) => {
          const { note, slower } = tripNote(t, live);
          return (
            <li key={t.id}>
              <a className={slower >= 10 ? "trip is-slow" : "trip"} href={t.mapsUrl} target="_blank" rel="noreferrer">
                <span className="trip-top">
                  <span className="trip-name">
                    {t.from} <span aria-label="to">→</span> {t.to}
                  </span>
                  {t.live && <span className="trip-time">{until(t.live.minutes * 60_000)}</span>}
                </span>
                <span className="trip-note">{note}</span>
              </a>
            </li>
          );
        })}
      </ul>
      {error && <p className="empty">{error}</p>}
    </section>
  );
}

// ---------- News ----------

export function News({ news, now }: { news: Source<NewsGroup[]> | null; now: number }) {
  const groups = news?.status === "ok" ? news.data : null;
  return (
    <section className="panel s-news optional" aria-labelledby="news-h">
      <h2 id="news-h">
        News
        <span className="aside">Just a few</span>
      </h2>
      {!groups ? (
        <Status source={news} what="headlines" />
      ) : (
        groups.map((g) => (
          <div key={g.id} className="news-group">
            {(groups.length > 1 || g.id === "local") && <h3>{g.title}</h3>}
            <ul className="headlines">
              {g.items.map((h) => (
                <li key={h.url}>
                  <a href={h.url} target="_blank" rel="noreferrer">
                    {h.title}
                  </a>
                  <span className="headline-meta">
                    {[h.source, g.id === "general" ? h.topic : "", h.published ? ago(h.published, now) : ""]
                      .filter(Boolean)
                      .join(", ")}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ))
      )}
    </section>
  );
}
