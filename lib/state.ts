// Shared app state + reducer. Runs on the client (optimistic updates) and on
// the server (authoritative copy in Redis), so it must stay pure.

export type Todo = {
  id: string;
  text: string;
  done: boolean;
  createdAt: string;
  doneAt?: string;
  /** Client-local YYYY-MM-DD it was finished (server runs in UTC). */
  doneDay?: string;
  /** YYYY-MM-DD of the day this todo is one of the "top 3". */
  focus?: string;
};

export type Habit = { id: string; name: string; emoji: string };

/** sleep: 1-4 (see SLEEP), energy: 1-5, moods: ids from MOODS. */
export type CheckIn = { sleep?: number; energy?: number; moods?: string[] };

export type Place = { name: string; lat: number; lon: number };

/** A drive you make often. The dashboard flips it to start from wherever you are. */
export type Route = { id: string; name: string; from: Place; to: Place };

export type Settings = {
  name: string;
  /** A fixed city, or null to follow each device's location. */
  location: Place | null;
  units: "metric" | "imperial";
  /** Google News edition, e.g. "US:en". */
  newsRegion: string;
  newsTopics: string[];
  customFeeds: string[];
  /** Wikipedia topics for the daily field notes (ids from FACT_TOPICS). */
  factTopics: string[];
  routes: Route[];
  /** Hours (0-24) the day ribbon spans. */
  dayStart: number;
  dayEnd: number;
};

export type AppState = {
  v: 1;
  todos: Todo[];
  habits: Habit[];
  /** day -> ids of habits done that day */
  habitLog: Record<string, string[]>;
  checkins: Record<string, CheckIn>;
  settings: Settings;
};

export type Action =
  | { type: "todo/add"; id: string; text: string; at: string; focus?: string }
  | { type: "todo/toggle"; id: string; at: string; day: string }
  | { type: "todo/edit"; id: string; text: string }
  | { type: "todo/delete"; id: string }
  | { type: "todo/focus"; id: string; day: string | null }
  | { type: "todo/carry"; ids: string[]; day: string }
  | { type: "habit/add"; id: string; name: string; emoji: string }
  | { type: "habit/delete"; id: string }
  | { type: "habit/toggle"; id: string; day: string }
  | { type: "checkin/set"; day: string; key: "sleep" | "energy"; value: number | null }
  | { type: "checkin/mood"; day: string; mood: string }
  | { type: "settings/set"; patch: Partial<Settings> };

export const TOP_LIMIT = 3;
export const ROUTE_LIMIT = 6;

export const SLEEP = ["Under 7 h", "About 7 h", "About 8 h", "8 h +"];
export const ENERGY = ["Empty", "Low", "Okay", "Good", "Full"];

/** Pick as many as fit. Tone only sets the chip's tint. */
export const MOODS = [
  { id: "excited", label: "Excited", icon: "🤩", tone: "bright" },
  { id: "inspired", label: "Inspired", icon: "✨", tone: "bright" },
  { id: "happy", label: "Happy", icon: "😊", tone: "bright" },
  { id: "grateful", label: "Grateful", icon: "🙏", tone: "bright" },
  { id: "curious", label: "Curious", icon: "🧭", tone: "bright" },
  { id: "hopeful", label: "Hopeful", icon: "🌱", tone: "bright" },
  { id: "focused", label: "Focused", icon: "🎯", tone: "bright" },
  { id: "calm", label: "Calm", icon: "🌊", tone: "bright" },
  { id: "pensive", label: "Pensive", icon: "🤔", tone: "between" },
  { id: "nostalgic", label: "Nostalgic", icon: "🍂", tone: "between" },
  { id: "restless", label: "Restless", icon: "🌀", tone: "between" },
  { id: "bored", label: "Bored", icon: "🥱", tone: "between" },
  { id: "tired", label: "Tired", icon: "😴", tone: "between" },
  { id: "stressed", label: "Stressed", icon: "😣", tone: "heavy" },
  { id: "anxious", label: "Anxious", icon: "😟", tone: "heavy" },
  { id: "frustrated", label: "Frustrated", icon: "😤", tone: "heavy" },
  { id: "lonely", label: "Lonely", icon: "🫥", tone: "heavy" },
  { id: "sad", label: "Sad", icon: "😢", tone: "heavy" },
  { id: "overwhelmed", label: "Overwhelmed", icon: "🌪️", tone: "heavy" },
  { id: "depressed", label: "Depressed", icon: "🌧️", tone: "heavy" },
] as const;

/** Picking one of these makes it a gentle, focus-mode day. */
export const HEAVY_MOODS: readonly string[] = ["overwhelmed", "depressed"];

export const DEFAULT_FACT_TOPICS = ["philosophy", "arts", "christianity", "religion", "ai", "technology"];

export const NEWS_TOPICS = [
  { id: "TOP", label: "Top stories" },
  { id: "LOCAL", label: "Near you" },
  { id: "WORLD", label: "World" },
  { id: "NATION", label: "National" },
  { id: "BUSINESS", label: "Business" },
  { id: "TECHNOLOGY", label: "Technology" },
  { id: "SCIENCE", label: "Science" },
  { id: "HEALTH", label: "Health" },
  { id: "SPORTS", label: "Sports" },
  { id: "ENTERTAINMENT", label: "Entertainment" },
] as const;

export function defaultState(): AppState {
  return {
    v: 1,
    todos: [],
    habits: [
      { id: "h-water", name: "Drink water", emoji: "💧" },
      { id: "h-move", name: "Move for 10 minutes", emoji: "🚶" },
      { id: "h-meds", name: "Meds / vitamins", emoji: "💊" },
    ],
    habitLog: {},
    checkins: {},
    settings: {
      name: "",
      location: null,
      units: "metric",
      newsRegion: "US:en",
      newsTopics: ["TOP", "LOCAL"],
      customFeeds: [],
      factTopics: DEFAULT_FACT_TOPICS,
      routes: [],
      dayStart: 7,
      dayEnd: 23,
    },
  };
}

/** Fill in fields added after a state was first saved. */
export function normalizeState(raw: unknown): AppState {
  const base = defaultState();
  if (!raw || typeof raw !== "object") return base;
  const s = raw as Partial<AppState>;
  return {
    v: 1,
    todos: Array.isArray(s.todos) ? s.todos : base.todos,
    habits: Array.isArray(s.habits) ? s.habits : base.habits,
    habitLog: s.habitLog && typeof s.habitLog === "object" ? s.habitLog : {},
    checkins: s.checkins && typeof s.checkins === "object" ? s.checkins : {},
    settings: { ...base.settings, ...(s.settings ?? {}) },
  };
}

export function applyAction(state: AppState, a: Action): AppState {
  switch (a.type) {
    case "todo/add": {
      if (state.todos.some((t) => t.id === a.id)) return state;
      const focus = a.focus && topFor(state, a.focus).length < TOP_LIMIT ? a.focus : undefined;
      const todo: Todo = { id: a.id, text: a.text, done: false, createdAt: a.at, focus };
      return { ...state, todos: [...state.todos, todo] };
    }
    case "todo/toggle":
      return mapTodo(state, a.id, (t) =>
        t.done
          ? { ...t, done: false, doneAt: undefined, doneDay: undefined }
          : { ...t, done: true, doneAt: a.at, doneDay: a.day },
      );
    case "todo/edit":
      return mapTodo(state, a.id, (t) => ({ ...t, text: a.text }));
    case "todo/delete":
      return { ...state, todos: state.todos.filter((t) => t.id !== a.id) };
    case "todo/focus": {
      if (a.day && topFor(state, a.day).length >= TOP_LIMIT) return state;
      return mapTodo(state, a.id, (t) => ({ ...t, focus: a.day ?? undefined }));
    }
    case "todo/carry": {
      let next = state;
      for (const id of a.ids) {
        if (topFor(next, a.day).length >= TOP_LIMIT) break;
        next = mapTodo(next, id, (t) => (t.done ? t : { ...t, focus: a.day }));
      }
      return next;
    }
    case "habit/add":
      if (state.habits.some((h) => h.id === a.id)) return state;
      return { ...state, habits: [...state.habits, { id: a.id, name: a.name, emoji: a.emoji }] };
    case "habit/delete":
      return { ...state, habits: state.habits.filter((h) => h.id !== a.id) };
    case "habit/toggle": {
      const done = state.habitLog[a.day] ?? [];
      const next = done.includes(a.id) ? done.filter((id) => id !== a.id) : [...done, a.id];
      return { ...state, habitLog: { ...state.habitLog, [a.day]: next } };
    }
    case "checkin/set": {
      const day = { ...(state.checkins[a.day] ?? {}) };
      if (a.value === null) delete day[a.key];
      else day[a.key] = a.value;
      return { ...state, checkins: { ...state.checkins, [a.day]: day } };
    }
    case "checkin/mood": {
      const day = { ...(state.checkins[a.day] ?? {}) };
      const moods = day.moods ?? [];
      day.moods = moods.includes(a.mood) ? moods.filter((m) => m !== a.mood) : [...moods, a.mood];
      return { ...state, checkins: { ...state.checkins, [a.day]: day } };
    }
    case "settings/set":
      return { ...state, settings: { ...state.settings, ...a.patch } };
  }
}

function mapTodo(state: AppState, id: string, fn: (t: Todo) => Todo): AppState {
  return { ...state, todos: state.todos.map((t) => (t.id === id ? fn(t) : t)) };
}

/** Today's top 3: focused on `day`, plus any finished today so wins stay visible. */
export function topFor(state: AppState, day: string): Todo[] {
  return state.todos.filter((t) => t.focus === day && (!t.done || t.doneDay === day));
}

/** Unfinished top-3 items from earlier days that could carry over. */
export function leftovers(state: AppState, day: string): Todo[] {
  return state.todos.filter((t) => !t.done && t.focus && t.focus < day);
}

export function streak(state: AppState, habitId: string, today: string): number {
  let n = 0;
  let d = today;
  // Today not done yet doesn't break the streak; it just hasn't grown.
  if (!(state.habitLog[d] ?? []).includes(habitId)) d = shiftDay(d, -1);
  while ((state.habitLog[d] ?? []).includes(habitId)) {
    n++;
    d = shiftDay(d, -1);
  }
  return n;
}

/** Drop old history so the stored document stays small. */
export function prune(state: AppState, today: string): AppState {
  const keepFrom = shiftDay(today, -120);
  const doneFrom = shiftDay(today, -30);
  const recent = <T,>(rec: Record<string, T>) =>
    Object.fromEntries(Object.entries(rec).filter(([day]) => day >= keepFrom));
  return {
    ...state,
    todos: state.todos.filter((t) => !t.done || (t.doneDay ?? today) >= doneFrom),
    habitLog: recent(state.habitLog),
    checkins: recent(state.checkins),
  };
}

// ---- dates (YYYY-MM-DD, local to whoever calls) ----

export function localDay(d: Date = new Date()): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function shiftDay(day: string, delta: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return localDay(new Date(y, m - 1, d + delta));
}

function pad(n: number) {
  return String(n).padStart(2, "0");
}
