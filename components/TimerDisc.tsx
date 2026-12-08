"use client";

import { useEffect, useRef, useState } from "react";
import type { CalEvent } from "@/lib/types";
import { hour, time } from "./format";

/**
 * A "time timer" drawn as an astrolabe: the brass wedge is the time left (up
 * to an hour) and shrinks back toward 12 o'clock as the minutes pass, with
 * the sighting rule riding its edge. Time you can see.
 */
export function TimerDisc({ minutes }: { minutes: number | null }) {
  const target = minutes === null ? 60 : Math.min(60, Math.max(0, minutes));
  const [shown, setShown] = useState(0);
  const from = useRef(0);

  useEffect(() => {
    const start = from.current;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      from.current = target;
      setShown(target);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const step = (t: number) => {
      const p = Math.min(1, (t - t0) / 900);
      const eased = 1 - Math.pow(1 - p, 3);
      const v = start + (target - start) * eased;
      from.current = v;
      setShown(v);
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target]);

  // A tick per minute on the limb, longer every five, longest at the quarters.
  const ticks = Array.from({ length: 60 }, (_, i) => {
    const a = (i / 60) * Math.PI * 2;
    const major = i % 5 === 0;
    const r1 = i % 15 === 0 ? 46 : major ? 50 : 53.5;
    return (
      <line
        key={i}
        x1={(60 + Math.sin(a) * r1).toFixed(2)}
        y1={(60 - Math.cos(a) * r1).toFixed(2)}
        x2={(60 + Math.sin(a) * 57).toFixed(2)}
        y2={(60 - Math.cos(a) * 57).toFixed(2)}
        className={major ? "disc-tick is-major" : "disc-tick"}
      />
    );
  });
  // The rete: a compass star behind the wedge.
  const rete = Array.from({ length: 8 }, (_, i) => {
    const a = (i / 8) * Math.PI + Math.PI / 8;
    return (
      <line
        key={i}
        x1={(60 + Math.sin(a) * 44).toFixed(2)}
        y1={(60 - Math.cos(a) * 44).toFixed(2)}
        x2={(60 - Math.sin(a) * 44).toFixed(2)}
        y2={(60 + Math.cos(a) * 44).toFixed(2)}
        className="disc-rete"
      />
    );
  });

  const deg = (shown / 60) * 360;
  const a = (deg * Math.PI) / 180;
  const edge = { x: 60 - 47 * Math.sin(a), y: 60 - 47 * Math.cos(a) };
  const tail = { x: 60 + 22 * Math.sin(a), y: 60 + 22 * Math.cos(a) };

  return (
    <svg className="disc" viewBox="0 0 120 120" aria-hidden>
      <circle cx="60" cy="60" r="58" className="disc-face" />
      {rete}
      <circle cx="60" cy="60" r="24" className="disc-rete" fill="none" />
      <path d={wedge(60, 60, 46, deg)} className={minutes === null ? "disc-wedge is-calm" : "disc-wedge"} />
      <circle cx="60" cy="60" r="49" className="disc-ring is-inner" />
      <circle cx="60" cy="60" r="57.5" className="disc-ring" />
      {ticks}
      <line x1={tail.x.toFixed(2)} y1={tail.y.toFixed(2)} x2={edge.x.toFixed(2)} y2={edge.y.toFixed(2)} className="disc-rule" />
      <circle cx={edge.x.toFixed(2)} cy={edge.y.toFixed(2)} r="2.6" className="disc-sight" />
      <circle cx="60" cy="60" r="5" className="disc-hub" />
    </svg>
  );
}

function wedge(cx: number, cy: number, r: number, deg: number) {
  if (deg <= 0.01) return "";
  if (deg >= 359.99) return `M${cx} ${cy - r} A${r} ${r} 0 1 0 ${cx} ${cy + r} A${r} ${r} 0 1 0 ${cx} ${cy - r} Z`;
  const a = (deg * Math.PI) / 180;
  // Counter-clockwise from 12, like the physical timers.
  const x = cx - r * Math.sin(a);
  const y = cy - r * Math.cos(a);
  return `M${cx} ${cy} L${cx} ${cy - r} A${r} ${r} 0 ${deg > 180 ? 1 : 0} 0 ${x.toFixed(2)} ${y.toFixed(2)} Z`;
}

/** The waking day as a strip: events as blocks, a marker for right now. */
export function DayRibbon({
  events,
  now,
  startHour,
  endHour,
}: {
  events: CalEvent[];
  now: number;
  startHour: number;
  endHour: number;
}) {
  const day = new Date(now);
  day.setHours(0, 0, 0, 0);
  const lo = day.getTime() + startHour * 3_600_000;
  const hi = day.getTime() + endHour * 3_600_000;
  const pct = (t: number) => Math.min(100, Math.max(0, ((t - lo) / (hi - lo)) * 100));

  const blocks = events
    .map((e) => ({ e, a: pct(+new Date(e.start)), b: pct(+new Date(e.end)) }))
    .filter(({ a, b }) => b > a);

  const labels: number[] = [];
  for (let h = Math.ceil(startHour / 3) * 3; h <= endHour; h += 3) labels.push(h);

  const nowPct = pct(now);
  const inside = now >= lo && now <= hi;
  const summary = `${blocks.length} ${blocks.length === 1 ? "event" : "events"} between ${hour(new Date(lo))} and ${hour(new Date(hi))}. It's ${time(now)}.`;

  return (
    <div className="ribbon" role="img" aria-label={summary}>
      <div className="ribbon-track">
        <div className="ribbon-past" style={{ width: `${nowPct}%` }} />
        {blocks.map(({ e, a, b }) => {
          const live = +new Date(e.start) <= now && now < +new Date(e.end);
          return (
            <div
              key={e.id}
              className={live ? "ribbon-ev is-live" : "ribbon-ev"}
              style={{ left: `${a}%`, width: `max(${b - a}%, 4px)` }}
            />
          );
        })}
      </div>
      {inside && <div className="ribbon-now" style={{ left: `${nowPct}%` }} />}
      <div className="ribbon-hours" aria-hidden>
        {labels.map((h) => (
          <span key={h} style={{ left: `${pct(day.getTime() + h * 3_600_000)}%` }}>
            {hour(new Date(day.getTime() + h * 3_600_000))}
          </span>
        ))}
      </div>
    </div>
  );
}
