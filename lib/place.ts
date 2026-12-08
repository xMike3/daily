import type { NextRequest } from "next/server";
import type { Place } from "./state";
import { reverseGeocode, type Locality, type Spot } from "./geo";

export type Area = Place & Locality & { source: "saved" | "device" | "ip" };

/** Coordinates the browser sent as ?lat=&lon= because it follows the device. */
export function deviceSpot(req: NextRequest): Spot | null {
  const qs = req.nextUrl.searchParams;
  const rawLat = qs.get("lat");
  const rawLon = qs.get("lon");
  if (rawLat === null || rawLon === null) return null;
  const lat = Number(rawLat);
  const lon = Number(rawLon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { lat: Math.round(lat * 100) / 100, lon: Math.round(lon * 100) / 100 };
}

/**
 * Where to get weather and local news for: a fixed city if one is saved,
 * otherwise the device's own location, otherwise Vercel's IP-based guess.
 */
export async function resolveArea(saved: Place | null, req: NextRequest): Promise<Area | null> {
  if (saved) {
    const [city, region] = saved.name.split(",").map((s) => s.trim());
    return { ...saved, city, region, source: "saved" };
  }

  const spot = deviceSpot(req);
  if (spot) {
    const loc = await reverseGeocode(spot.lat, spot.lon);
    return { name: loc?.city ?? loc?.region ?? "Your area", ...spot, ...loc, source: "device" };
  }

  const lat = Number(req.headers.get("x-vercel-ip-latitude"));
  const lon = Number(req.headers.get("x-vercel-ip-longitude"));
  if (!lat || !lon) return null;
  const rawCity = req.headers.get("x-vercel-ip-city");
  const city = rawCity ? decodeURIComponent(rawCity) : undefined;
  const country = req.headers.get("x-vercel-ip-country");
  const sub = req.headers.get("x-vercel-ip-country-region");
  return {
    name: city ?? "Your area",
    lat,
    lon,
    city,
    iso: country && sub ? `${country}-${sub}` : undefined,
    source: "ip",
  };
}
