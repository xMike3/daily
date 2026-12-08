import type { Place, Route } from "./state";
import { distanceKm, type Spot } from "./geo";
import type { Trip, Trips } from "./types";

// Live drive times from TomTom's routing API (free key, 2,500 requests a
// day, no card). Without a key, each route still gets a one-tap Google Maps
// link, which shows traffic too.

export function trafficConfigured() {
  return Boolean(process.env.TOMTOM_API_KEY?.trim());
}

const ISSUE: Record<string, string> = { JAM: "slow traffic", ROAD_WORK: "roadworks", ROAD_CLOSURE: "a closure" };

type TomTomRoute = {
  summary: {
    lengthInMeters: number;
    travelTimeInSeconds: number;
    historicTrafficTravelTimeInSeconds?: number;
    noTrafficTravelTimeInSeconds?: number;
    arrivalTime: string;
  };
  sections?: { sectionType: string; simpleCategory?: string; delayInSeconds?: number; magnitudeOfDelay?: number }[];
};

export async function getTrips(routes: Route[], here: Spot | null): Promise<Trips> {
  const key = process.env.TOMTOM_API_KEY?.trim();
  let failed = 0;
  const trips = await Promise.all(
    routes.map(async (r): Promise<Trip> => {
      // Start from whichever end you're closer to.
      const flip = here !== null && distanceKm(here, r.to) < distanceKm(here, r.from);
      const [from, to] = flip ? [r.to, r.from] : [r.from, r.to];
      const trip: Trip = { id: r.id, from: from.name, to: to.name, mapsUrl: mapsUrl(from, to) };
      if (!key) return trip;
      try {
        trip.live = await drive(from, to, key);
      } catch {
        failed++;
      }
      return trip;
    }),
  );
  return {
    trips,
    live: Boolean(key),
    error: failed && failed === routes.length ? "Live traffic didn't load. The map links still work." : undefined,
  };
}

async function drive(from: Place, to: Place, key: string): Promise<Trip["live"]> {
  const params = new URLSearchParams({
    key,
    traffic: "true",
    travelMode: "car",
    routeRepresentation: "summaryOnly",
    computeTravelTimeFor: "all",
    sectionType: "traffic",
  });
  const res = await fetch(
    `https://api.tomtom.com/routing/1/calculateRoute/${from.lat},${from.lon}:${to.lat},${to.lon}/json?${params}`,
    { next: { revalidate: 300 }, signal: AbortSignal.timeout(8000) },
  );
  if (!res.ok) throw new Error(String(res.status));
  const body = (await res.json()) as { routes?: TomTomRoute[] };
  const route = body.routes?.[0];
  if (!route) throw new Error("no route");
  const s = route.summary;
  const usual = s.historicTrafficTravelTimeInSeconds ?? s.noTrafficTravelTimeInSeconds;
  const issues = [
    ...new Set(
      (route.sections ?? [])
        .filter((x) => x.sectionType === "TRAFFIC" && ((x.delayInSeconds ?? 0) >= 60 || x.simpleCategory === "ROAD_CLOSURE"))
        .map((x) => ISSUE[x.simpleCategory ?? ""])
        .filter(Boolean),
    ),
  ];
  return {
    minutes: Math.round(s.travelTimeInSeconds / 60),
    usual: usual ? Math.round(usual / 60) : undefined,
    km: Math.round(s.lengthInMeters / 1000),
    arrive: s.arrivalTime,
    issues,
  };
}

function mapsUrl(from: Place, to: Place) {
  const p = new URLSearchParams({
    api: "1",
    origin: `${from.lat},${from.lon}`,
    destination: `${to.lat},${to.lon}`,
    travelmode: "driving",
  });
  return `https://www.google.com/maps/dir/?${p}`;
}
