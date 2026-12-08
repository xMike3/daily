// Shapes the API routes return to the dashboard.

export type Source<T> =
  | { status: "ok"; data: T; demo?: boolean }
  | { status: "setup"; message: string }
  | { status: "error"; message: string };

export type CalEvent = {
  id: string;
  title: string;
  location?: string;
  allDay: boolean;
  /** ISO instant for timed events, YYYY-MM-DD for all-day events. */
  start: string;
  /** ISO instant, or exclusive YYYY-MM-DD for all-day events. */
  end: string;
};

export type Mail = {
  id: string;
  from: string;
  subject: string;
  date: string;
  url?: string;
  important: boolean;
};

export type Inbox = {
  /** The address this inbox belongs to. */
  account: string;
  unread: number;
  items: Mail[];
  webUrl?: string;
  /** Set when this one account couldn't be read; the others still show. */
  error?: string;
};

export type NudgeKind = "storm" | "snow" | "cold" | "hot" | "uv";

export type Rain =
  | { kind: "now"; until?: string; snow: boolean }
  | { kind: "later"; at: string; chance: number; likely: boolean; snow: boolean }
  | { kind: "dry" };

export type Wind = {
  level: "light" | "breezy" | "windy" | "strong";
  /** Strongest gust and sustained speed in the window, in `unit`. */
  gust: number;
  speed: number;
  unit: "km/h" | "mph";
  at?: string;
  /** Compass direction the wind blows from. */
  from?: string;
};

export type Weather = {
  place: string;
  lat: number;
  lon: number;
  /** True when the place is only a guess from the connection. */
  approximate: boolean;
  units: "metric" | "imperial";
  now: { temp: number; feels: number; code: number; isDay: boolean };
  today: { high: number; low: number; rainChance: number; uvMax: number; sunset: string };
  hours: { time: string; temp: number; rain: number; code: number; isDay: boolean }[];
  /** How far rain and wind look: the rest of today, or through tomorrow once it's late. */
  ahead: "today" | "tomorrow";
  rain: Rain;
  wind: Wind;
  nudges: { kind: NudgeKind; at?: string }[];
};

export type Headline = { title: string; source: string; url: string; topic: string; published?: string };

export type NewsGroup = { id: "local" | "general"; title: string; items: Headline[] };

export type Trip = {
  id: string;
  /** Ends in the direction shown, which flips to start from where you are. */
  from: string;
  to: string;
  mapsUrl: string;
  live?: {
    minutes: number;
    /** Minutes it usually takes at this time of day, when known. */
    usual?: number;
    km: number;
    arrive: string;
    /** Plain words for what's slowing things down, e.g. "roadworks". */
    issues: string[];
  };
};

export type Fact = {
  topic: string;
  title: string;
  text: string;
  url: string;
  image?: string;
  /** On your Wikipedia watchlist (only known when the account is connected). */
  watched?: boolean;
};

export type JournalEntry = { day: string; text: string; updatedAt: string };

export type Trips = { trips: Trip[]; live: boolean; error?: string };

export type Meta = {
  storage: "postgres" | "redis" | "file" | "memory";
  calendar: boolean;
  email: boolean;
  demo: boolean;
  auth: "open" | "password" | "misconfigured";
  traffic: boolean;
  /** Google sign-in: whether it's set up, and which accounts are connected. */
  google: { ready: boolean; accounts: { email: string; gmail: boolean; calendar: boolean }[] };
  /** Wikipedia account name when WIKIPEDIA_TOKEN works. */
  wikipedia: string | null;
  /** Spotify: set up (SPOTIFY_CLIENT_ID), who's connected, and whether it needs signing in again. */
  spotify: { ready: boolean; user: string | null; reconnect: boolean };
};

// ---- music (Spotify) ----

export type MusicRange = "today" | "week" | "month";
export type SpotifyTerm = "short" | "medium" | "long";

export type Listen = {
  at: string;
  trackId: string;
  track: string;
  artists: { id: string; name: string }[];
  album: string;
  image: string | null;
  ms: number;
  url: string;
};

export type NowPlaying = {
  track: string;
  artists: string;
  image: string | null;
  url: string;
  playing: boolean;
  progressMs: number;
  durationMs: number;
};

export type RankedArtist = { id: string; name: string; image: string | null; url: string; plays: number; minutes: number };
export type RankedTrack = { id: string; name: string; artists: string; image: string | null; url: string; plays: number };
/** share: 0-1 of the listening time that has genre data. */
export type GenreShare = { genre: string; share: number };

export type MusicSummary = {
  range: MusicRange;
  minutes: number;
  plays: number;
  artists: number;
  tracks: number;
  /** Minutes per local day, oldest first (week and month only). */
  days: { day: string; minutes: number }[];
  /** Minutes per hour of the day, 0-23. */
  hours: number[];
  topArtists: RankedArtist[];
  topTracks: RankedTrack[];
  genres: GenreShare[];
  /** Share of listening time whose artists have genre data (0-1). */
  genreCoverage: number;
  /** Artists heard for the first time in this range; null without stored history. */
  discoveries: RankedArtist[] | null;
  recent: Listen[];
  /** Days in a row with some listening, up to today; null without stored history. */
  streak: number | null;
  /** First stored play, so "since" makes sense. */
  since: string | null;
};

export type MusicData = {
  /** True when plays are stored (Postgres), false when only the last 50 are known. */
  history: boolean;
  summary: MusicSummary;
  now: NowPlaying | null;
};

export type SpotifyTop = { term: SpotifyTerm; artists: RankedArtist[]; tracks: RankedTrack[]; genres: GenreShare[] };

export type GenreRec = {
  genre: string;
  /** Your genres it sits next to. */
  near: string[];
  artists: { id: string; name: string; image: string | null; url: string }[];
  searchUrl: string;
};
