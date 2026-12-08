"use client";

import Link from "next/link";
import type { CalEvent, Source } from "@/lib/types";
import { DayRibbon, TimerDisc } from "./TimerDisc";
import { Pin } from "./Icons";
import { time, timeRange, until } from "./format";

type Props = {
  cal: Source<CalEvent[]> | null;
  today: CalEvent[];
  tomorrow: CalEvent[];
  now: number;
  startHour: number;
  endHour: number;
};

export function NextUp({ cal, today, tomorrow, now, startHour, endHour }: Props) {
  const current = today.find((e) => +new Date(e.start) <= now && now < +new Date(e.end));
  const next = today.find((e) => +new Date(e.start) > now);

  let body: React.ReactNode;
  let minutes: number | null = null;

  if (!cal) {
    body = <p className="hero-label">Looking at your calendar…</p>;
  } else if (cal.status !== "ok") {
    body = (
      <>
        <p className="hero-label">Next up</p>
        <p className="hero-title">Your calendar isn&apos;t connected yet</p>
        <p className="hero-meta">
          {cal.message} <Link href="/settings#connections">How to connect it</Link>
        </p>
      </>
    );
  } else if (current) {
    minutes = (+new Date(current.end) - now) / 60_000;
    body = (
      <>
        <p className="hero-label">Happening now</p>
        <p className="hero-title">{current.title}</p>
        <p className="hero-when">Ends in {until(+new Date(current.end) - now)}</p>
        <p className="hero-meta">
          {next ? (
            <>
              Then {next.title} at {time(next.start)}
            </>
          ) : (
            "Nothing after this today"
          )}
        </p>
      </>
    );
  } else if (next) {
    minutes = (+new Date(next.start) - now) / 60_000;
    body = (
      <>
        <p className="hero-label">Next up</p>
        <p className="hero-title">{next.title}</p>
        <p className="hero-when">In {until(+new Date(next.start) - now)}</p>
        <p className="hero-meta is-row">
          <span>{timeRange(next)}</span>
          {next.location && (
            <span className="hero-place">
              <Pin /> {next.location}
            </span>
          )}
        </p>
      </>
    );
  } else {
    const first = tomorrow[0];
    body = (
      <>
        <p className="hero-label">Next up</p>
        <p className="hero-title">{today.length ? "That's the calendar done for today" : "No events today"}</p>
        <p className="hero-meta">
          {first ? `Tomorrow starts with ${first.title} at ${time(first.start)}.` : "Tomorrow is clear too."}
        </p>
      </>
    );
  }

  return (
    <section className="hero s-next" aria-label="Next up">
      <div className="hero-main">
        <TimerDisc minutes={cal?.status === "ok" ? minutes : 0} />
        <div className="hero-text">
          {body}
        </div>
      </div>
      {cal?.status === "ok" && <DayRibbon events={today} now={now} startHour={startHour} endHour={endHour} />}
    </section>
  );
}
