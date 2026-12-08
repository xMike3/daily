import type { CalEvent } from "@/lib/types";
import { localDay, shiftDay } from "@/lib/state";

const timeFmt = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const hourFmt = new Intl.DateTimeFormat(undefined, { hour: "numeric" });

export const time = (iso: string | number | Date) => timeFmt.format(new Date(iso));
export const hour = (d: Date) => hourFmt.format(d);

export function timeRange(e: CalEvent) {
  return `${time(e.start)} – ${time(e.end)}`;
}

/** "in 5 min", "in 1 h 20 min" */
export function until(ms: number) {
  const total = Math.max(0, Math.round(ms / 60_000));
  if (total < 1) return "now";
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/** "5:00 PM" today, "tomorrow 8:00 AM" after that. */
export function when(iso: string, now: number) {
  const d = new Date(iso);
  const today = localDay(new Date(now));
  if (localDay(d) === today) return time(d);
  if (localDay(d) === shiftDay(today, 1)) return `tomorrow ${time(d)}`;
  return `${d.toLocaleDateString(undefined, { weekday: "long" })} ${time(d)}`;
}

/** "just now", "25 min ago", "3 h ago", "yesterday" */
export function ago(iso: string, now: number) {
  const min = Math.round((now - +new Date(iso)) / 60_000);
  if (min < 5) return "just now";
  if (min < 60) return `${min} min ago`;
  if (min < 24 * 60) return `${Math.round(min / 60)} h ago`;
  return localDay(new Date(iso)) === shiftDay(localDay(new Date(now)), -1) ? "yesterday" : `${Math.round(min / 1440)} days ago`;
}

export function mailWhen(iso: string, now: number) {
  const d = new Date(iso);
  const day = localDay(d);
  const today = localDay(new Date(now));
  if (day === today) return time(d);
  if (day === shiftDay(today, -1)) return "Yesterday";
  return d.toLocaleDateString(undefined, { weekday: "short" });
}

export function greeting(now: number) {
  const h = new Date(now).getHours();
  if (h < 5) return "Still up";
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

/** Today/tomorrow split, done in the browser's own timezone. */
export function bucketEvents(events: CalEvent[], now: number) {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const mid = new Date(start);
  mid.setDate(mid.getDate() + 1);
  const end = new Date(start);
  end.setDate(end.getDate() + 2);
  const today = localDay(start);
  const tomorrow = localDay(mid);

  const timed = events.filter((e) => !e.allDay).sort((a, b) => +new Date(a.start) - +new Date(b.start));
  const overlaps = (e: CalEvent, a: Date, b: Date) => new Date(e.end) > a && new Date(e.start) < b;
  const coversDay = (e: CalEvent, day: string) => e.allDay && e.start <= day && e.end > day;

  return {
    today: timed.filter((e) => overlaps(e, start, mid)),
    todayAllDay: events.filter((e) => coversDay(e, today)),
    tomorrow: timed.filter((e) => new Date(e.start) >= mid && new Date(e.start) < end),
    tomorrowAllDay: events.filter((e) => coversDay(e, tomorrow)),
  };
}

// WMO weather codes, as used by Open-Meteo.
export function weatherLabel(code: number, isDay = true): { label: string; icon: string } {
  if (code === 0) return { label: "Clear", icon: isDay ? "☀️" : "🌙" };
  if (code === 1) return { label: "Mostly clear", icon: isDay ? "🌤️" : "🌙" };
  if (code === 2) return { label: "Partly cloudy", icon: "⛅" };
  if (code === 3) return { label: "Cloudy", icon: "☁️" };
  if (code === 45 || code === 48) return { label: "Foggy", icon: "🌫️" };
  if (code >= 51 && code <= 57) return { label: "Drizzle", icon: "🌦️" };
  if (code >= 61 && code <= 67) return { label: "Rain", icon: "🌧️" };
  if (code >= 71 && code <= 77) return { label: "Snow", icon: "🌨️" };
  if (code >= 80 && code <= 82) return { label: "Showers", icon: "🌦️" };
  if (code === 85 || code === 86) return { label: "Snow showers", icon: "🌨️" };
  if (code >= 95) return { label: "Thunderstorms", icon: "⛈️" };
  return { label: "Mixed", icon: "🌥️" };
}
