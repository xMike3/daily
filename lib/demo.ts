import type { CalEvent, Inbox } from "./types";

// DEMO=1 fills the calendar and inbox with sample data so the dashboard can
// be previewed before any accounts are connected.

export function isDemo() {
  return process.env.DEMO === "1";
}

function at(dayOffset: number, h: number, m = 0) {
  const d = new Date();
  d.setDate(d.getDate() + dayOffset);
  d.setHours(h, m, 0, 0);
  return d.toISOString();
}

function inMinutes(min: number) {
  const d = new Date(Date.now() + min * 60_000);
  d.setSeconds(0, 0);
  d.setMinutes(Math.round(d.getMinutes() / 5) * 5);
  return d;
}

export function demoEvents(): CalEvent[] {
  const next = inMinutes(38);
  const nextEnd = new Date(next.getTime() + 45 * 60_000);
  const later = new Date(nextEnd.getTime() + 150 * 60_000);
  const day = (offset: number) => {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  return [
    { id: "d0", title: "Mom's birthday", allDay: true, start: day(0), end: day(1) },
    { id: "d1", title: "Standup", allDay: false, start: at(0, 9, 30), end: at(0, 9, 45) },
    { id: "d2", title: "Dentist", location: "Smile Clinic, 4th floor", allDay: false, start: next.toISOString(), end: nextEnd.toISOString() },
    { id: "d3", title: "Call with Ana about the move", allDay: false, start: later.toISOString(), end: new Date(later.getTime() + 30 * 60_000).toISOString() },
    { id: "d4", title: "Gym", allDay: false, start: at(0, 19), end: at(0, 20) },
    { id: "d5", title: "Design review", allDay: false, start: at(1, 10), end: at(1, 11) },
    { id: "d6", title: "Lunch with Sam", allDay: false, start: at(1, 13), end: at(1, 14) },
  ];
}

export function demoInbox(): Inbox {
  const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
  return {
    account: "you@example.com",
    unread: 4,
    webUrl: "https://mail.google.com/",
    items: [
      { id: "m1", from: "Ana Ruiz", subject: "Moving boxes — can you confirm Saturday?", date: ago(25), important: true },
      { id: "m2", from: "City Water Utility", subject: "Your October bill is ready", date: ago(140), important: true },
      { id: "m3", from: "Leo (landlord)", subject: "Re: heater repair", date: ago(600), important: false },
      { id: "m4", from: "Course Team", subject: "Week 3 notes are up", date: ago(1500), important: false },
    ],
  };
}
