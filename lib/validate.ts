import { MOODS, NEWS_TOPICS, ROUTE_LIMIT, SLEEP, type Action, type Place, type Route, type Settings } from "./state";
import { FACT_TOPICS } from "./topics";

// The server only trusts actions that pass these checks. Anything else is
// rejected before it touches the stored state.

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[\w-]{1,48}$/;
const TOPIC_IDS = new Set<string>(NEWS_TOPICS.map((t) => t.id));
const MOOD_IDS = new Set<string>(MOODS.map((m) => m.id));
const FACT_IDS = new Set<string>(FACT_TOPICS.map((t) => t.id));

const str = (v: unknown, max: number): v is string =>
  typeof v === "string" && v.trim().length > 0 && v.length <= max;
const day = (v: unknown): v is string => typeof v === "string" && DAY.test(v);
const id = (v: unknown): v is string => typeof v === "string" && ID.test(v);
const iso = (v: unknown): v is string => typeof v === "string" && !Number.isNaN(Date.parse(v));

export function parseAction(input: unknown): Action | null {
  if (!input || typeof input !== "object") return null;
  const a = input as Record<string, unknown>;
  switch (a.type) {
    case "todo/add":
      return id(a.id) && str(a.text, 300) && iso(a.at) && (a.focus === undefined || day(a.focus))
        ? { type: a.type, id: a.id, text: a.text.trim(), at: a.at, focus: a.focus as string | undefined }
        : null;
    case "todo/toggle":
      return id(a.id) && iso(a.at) && day(a.day) ? { type: a.type, id: a.id, at: a.at, day: a.day } : null;
    case "todo/edit":
      return id(a.id) && str(a.text, 300) ? { type: a.type, id: a.id, text: a.text.trim() } : null;
    case "todo/delete":
      return id(a.id) ? { type: a.type, id: a.id } : null;
    case "todo/focus":
      return id(a.id) && (a.day === null || day(a.day)) ? { type: a.type, id: a.id, day: a.day } : null;
    case "todo/carry":
      return Array.isArray(a.ids) && a.ids.length <= 20 && a.ids.every(id) && day(a.day)
        ? { type: a.type, ids: a.ids as string[], day: a.day }
        : null;
    case "habit/add":
      return id(a.id) && str(a.name, 60) && str(a.emoji, 16)
        ? { type: a.type, id: a.id, name: a.name.trim(), emoji: a.emoji.trim() }
        : null;
    case "habit/delete":
      return id(a.id) ? { type: a.type, id: a.id } : null;
    case "habit/toggle":
      return id(a.id) && day(a.day) ? { type: a.type, id: a.id, day: a.day } : null;
    case "checkin/set": {
      const max = a.key === "sleep" ? SLEEP.length : a.key === "energy" ? 5 : 0;
      const valOk = a.value === null || (Number.isInteger(a.value) && (a.value as number) >= 1 && (a.value as number) <= max);
      return max && valOk && day(a.day)
        ? { type: a.type, day: a.day, key: a.key as "sleep" | "energy", value: a.value as number | null }
        : null;
    }
    case "checkin/mood":
      return day(a.day) && typeof a.mood === "string" && MOOD_IDS.has(a.mood)
        ? { type: a.type, day: a.day, mood: a.mood }
        : null;
    case "settings/set": {
      const patch = parseSettings(a.patch);
      return patch ? { type: a.type, patch } : null;
    }
    default:
      return null;
  }
}

function parseSettings(input: unknown): Partial<Settings> | null {
  if (!input || typeof input !== "object") return null;
  const p = input as Record<string, unknown>;
  const out: Partial<Settings> = {};
  for (const [key, v] of Object.entries(p)) {
    switch (key) {
      case "name":
        if (typeof v !== "string" || v.length > 40) return null;
        out.name = v.trim();
        break;
      case "location": {
        const loc = v === null ? null : parsePlace(v);
        if (loc === undefined) return null;
        out.location = loc;
        break;
      }
      case "routes": {
        if (!Array.isArray(v) || v.length > ROUTE_LIMIT) return null;
        const routes = v.map(parseRoute);
        if (routes.some((r) => !r)) return null;
        out.routes = routes as Route[];
        break;
      }
      case "units":
        if (v !== "metric" && v !== "imperial") return null;
        out.units = v;
        break;
      case "newsRegion":
        if (typeof v !== "string" || !/^[A-Z]{2}:[a-zA-Z-]{2,7}$/.test(v)) return null;
        out.newsRegion = v;
        break;
      case "newsTopics":
        if (!Array.isArray(v) || v.length > 10 || !v.every((t) => TOPIC_IDS.has(t))) return null;
        out.newsTopics = v as string[];
        break;
      case "factTopics":
        if (!Array.isArray(v) || v.length > FACT_IDS.size || !v.every((t) => FACT_IDS.has(t))) return null;
        out.factTopics = v as string[];
        break;
      case "customFeeds":
        if (!Array.isArray(v) || v.length > 8 || !v.every(isFeedUrl)) return null;
        out.customFeeds = v as string[];
        break;
      case "dayStart":
      case "dayEnd":
        if (!Number.isInteger(v) || (v as number) < 0 || (v as number) > 24) return null;
        out[key] = v as number;
        break;
      default:
        return null;
    }
  }
  if (out.dayStart !== undefined && out.dayEnd !== undefined && out.dayStart >= out.dayEnd) return null;
  return out;
}

function parsePlace(v: unknown): Place | undefined {
  if (!v || typeof v !== "object") return undefined;
  const p = v as Record<string, unknown>;
  if (!str(p.name, 120) || !isCoord(p.lat, 90) || !isCoord(p.lon, 180)) return undefined;
  return { name: p.name.trim(), lat: p.lat as number, lon: p.lon as number };
}

function parseRoute(v: unknown): Route | undefined {
  if (!v || typeof v !== "object") return undefined;
  const r = v as Record<string, unknown>;
  const from = parsePlace(r.from);
  const to = parsePlace(r.to);
  if (!id(r.id) || !str(r.name, 60) || !from || !to) return undefined;
  return { id: r.id, name: r.name.trim(), from, to };
}

function isCoord(v: unknown, max: number) {
  return typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= max;
}

function isFeedUrl(v: unknown) {
  if (typeof v !== "string" || v.length > 500) return false;
  try {
    const u = new URL(v);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}
