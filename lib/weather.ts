import type { NudgeKind, Rain, Source, Weather, Wind } from "./types";

// Open-Meteo: free, no API key. Times come back in the location's timezone;
// we convert them to ISO instants so the browser can format them.

const RAIN_CODES = new Set([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82]);
const SNOW_CODES = new Set([71, 73, 75, 77, 85, 86]);
const STORM_CODES = new Set([95, 96, 99]);
const WET_CODES = new Set([...RAIN_CODES, ...SNOW_CODES, ...STORM_CODES]);

type OpenMeteo = {
  utc_offset_seconds: number;
  current: {
    time: string;
    temperature_2m: number;
    apparent_temperature: number;
    weather_code: number;
    is_day: number;
    precipitation: number;
  };
  hourly: {
    time: string[];
    temperature_2m: number[];
    apparent_temperature: number[];
    precipitation_probability: (number | null)[];
    weather_code: number[];
    is_day: number[];
    uv_index: (number | null)[];
    wind_speed_10m: number[];
    wind_gusts_10m: number[];
    wind_direction_10m: number[];
  };
  daily: {
    temperature_2m_max: number[];
    temperature_2m_min: number[];
    precipitation_probability_max: (number | null)[];
    uv_index_max: (number | null)[];
    sunset: string[];
  };
};

export type ForecastPlace = { name: string; lat: number; lon: number; approximate?: boolean };

export async function getWeather(place: ForecastPlace, units: "metric" | "imperial"): Promise<Source<Weather>> {
  const params = new URLSearchParams({
    latitude: String(place.lat),
    longitude: String(place.lon),
    timezone: "auto",
    forecast_days: "2",
    wind_speed_unit: "kmh",
    current: "temperature_2m,apparent_temperature,weather_code,is_day,precipitation",
    hourly:
      "temperature_2m,apparent_temperature,precipitation_probability,weather_code,is_day,uv_index,wind_speed_10m,wind_gusts_10m,wind_direction_10m",
    daily: "temperature_2m_max,temperature_2m_min,precipitation_probability_max,uv_index_max,sunset",
  });
  if (units === "imperial") params.set("temperature_unit", "fahrenheit");

  const res = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`, {
    next: { revalidate: 600 },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return { status: "error", message: "The weather service didn't answer. It'll try again shortly." };
  const w = (await res.json()) as OpenMeteo;
  const h = w.hourly;

  const toIso = (local: string) => new Date(`${local}:00${offset(w.utc_offset_seconds)}`).toISOString();
  const nowIdx = Math.max(0, h.time.findIndex((t) => t >= w.current.time.slice(0, 13) + ":00"));
  const today = w.current.time.slice(0, 10);
  const idx = (pred: (t: string) => boolean) => h.time.map((t, i) => ({ t, i })).filter(({ t, i }) => i >= nowIdx && pred(t));

  const hours = h.time.slice(nowIdx, nowIdx + 13).map((t, i) => ({
    time: toIso(t),
    temp: Math.round(h.temperature_2m[nowIdx + i]),
    rain: h.precipitation_probability[nowIdx + i] ?? 0,
    code: h.weather_code[nowIdx + i],
    isDay: h.is_day[nowIdx + i] === 1,
  }));

  // Nudges look at the rest of today's waking hours.
  const rest = idx((t) => t.slice(0, 10) === today && Number(t.slice(11, 13)) <= 22);
  // Rain and wind answer "what's coming": the rest of today, or once it's
  // late, through tomorrow evening.
  const lateNow = Number(h.time[nowIdx]?.slice(11, 13) ?? 0) >= 20;
  const ahead = lateNow
    ? idx((t) => t.slice(0, 10) === today || Number(t.slice(11, 13)) <= 22)
    : idx((t) => t.slice(0, 10) === today);

  const chance = (i: number) => h.precipitation_probability[i] ?? 0;
  const rainingNow = WET_CODES.has(w.current.weather_code) || w.current.precipitation > 0;
  let rain: Rain;
  if (rainingNow) {
    const dry = ahead.find(({ i }) => i > nowIdx && chance(i) < 40 && !WET_CODES.has(h.weather_code[i]));
    rain = { kind: "now", until: dry ? toIso(dry.t) : undefined, snow: SNOW_CODES.has(w.current.weather_code) };
  } else {
    const peak = Math.max(0, ...ahead.map(({ i }) => chance(i)));
    const likely = ahead.find(({ i }) => chance(i) >= 50);
    const maybe = ahead.find(({ i }) => chance(i) >= 25);
    const first = likely ?? maybe;
    rain = first
      ? { kind: "later", at: toIso(first.t), chance: peak, likely: Boolean(likely), snow: SNOW_CODES.has(h.weather_code[first.i]) }
      : { kind: "dry" };
  }

  const wind = windFor(ahead.map(({ t, i }) => ({ t, gust: h.wind_gusts_10m[i], speed: h.wind_speed_10m[i], dir: h.wind_direction_10m[i] })), units, toIso);

  const nudges: { kind: NudgeKind; at?: string }[] = [];
  const cold = units === "metric" ? 8 : 46;
  const hot = units === "metric" ? 30 : 86;
  const storm = STORM_CODES.has(w.current.weather_code) ? { t: "" } : rest.find(({ i }) => STORM_CODES.has(h.weather_code[i]));
  const snow = rest.find(({ i }) => SNOW_CODES.has(h.weather_code[i]));
  if (storm) nudges.push({ kind: "storm", at: storm.t ? toIso(storm.t) : undefined });
  else if (snow && !rainingNow) nudges.push({ kind: "snow", at: toIso(snow.t) });
  const feels = rest.map(({ i }) => h.apparent_temperature[i]);
  if (feels.length && Math.min(...feels) <= cold) nudges.push({ kind: "cold" });
  else if (feels.length && Math.max(...feels) >= hot) nudges.push({ kind: "hot" });
  if (nudges.length < 2 && Math.max(0, ...rest.map(({ i }) => h.uv_index[i] ?? 0)) >= 6) nudges.push({ kind: "uv" });

  return {
    status: "ok",
    data: {
      place: place.name,
      lat: place.lat,
      lon: place.lon,
      approximate: Boolean(place.approximate),
      units,
      now: {
        temp: Math.round(w.current.temperature_2m),
        feels: Math.round(w.current.apparent_temperature),
        code: w.current.weather_code,
        isDay: w.current.is_day === 1,
      },
      today: {
        high: Math.round(w.daily.temperature_2m_max[0]),
        low: Math.round(w.daily.temperature_2m_min[0]),
        rainChance: w.daily.precipitation_probability_max[0] ?? 0,
        uvMax: w.daily.uv_index_max[0] ?? 0,
        sunset: toIso(w.daily.sunset[0]),
      },
      hours,
      ahead: lateNow ? "tomorrow" : "today",
      rain,
      wind,
      nudges: nudges.slice(0, 2),
    },
  };
}

const COMPASS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];

function windFor(
  hours: { t: string; gust: number; speed: number; dir: number }[],
  units: "metric" | "imperial",
  toIso: (t: string) => string,
): Wind {
  const top = hours.reduce<(typeof hours)[number] | null>((best, x) => (!best || x.gust > best.gust ? x : best), null);
  const gust = top?.gust ?? 0;
  const speed = Math.max(0, ...hours.map((x) => x.speed));
  // Thresholds in km/h, roughly where a walk or a drive starts to feel it.
  const level: Wind["level"] =
    gust >= 75 || speed >= 50 ? "strong" : gust >= 55 || speed >= 38 ? "windy" : gust >= 35 || speed >= 22 ? "breezy" : "light";
  const toUnit = (kmh: number) => Math.round(units === "imperial" ? kmh * 0.621371 : kmh);
  return {
    level,
    gust: toUnit(gust),
    speed: toUnit(speed),
    unit: units === "imperial" ? "mph" : "km/h",
    at: top ? toIso(top.t) : undefined,
    from: top ? COMPASS[Math.round(((top.dir % 360) + 360) % 360 / 45) % 8] : undefined,
  };
}

function offset(seconds: number) {
  const sign = seconds < 0 ? "-" : "+";
  const abs = Math.abs(seconds);
  const hh = String(Math.floor(abs / 3600)).padStart(2, "0");
  const mm = String(Math.floor((abs % 3600) / 60)).padStart(2, "0");
  return `${sign}${hh}:${mm}`;
}

export type GeoResult = { name: string; detail: string; lat: number; lon: number };

export async function searchPlaces(q: string): Promise<GeoResult[]> {
  const params = new URLSearchParams({ name: q, count: "6", language: "en", format: "json" });
  const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?${params}`, {
    next: { revalidate: 86400 },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return [];
  const body = (await res.json()) as {
    results?: { name: string; admin1?: string; country?: string; latitude: number; longitude: number }[];
  };
  return (body.results ?? []).map((r) => ({
    name: r.name,
    detail: [r.admin1, r.country].filter(Boolean).join(", "),
    lat: r.latitude,
    lon: r.longitude,
  }));
}
