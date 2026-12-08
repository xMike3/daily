// Place lookups through OpenStreetMap's Nominatim (free, no key). Its usage
// policy asks for an identifying user agent, at most one request a second and
// no search-as-you-type, so results are cached and searches run on submit.

const NOMINATIM = "https://nominatim.openstreetmap.org";
const HEADERS = { "user-agent": "daily-briefing/1.0 (personal dashboard)" };

export type Spot = { lat: number; lon: number };

/** City and region names for a point, e.g. Pamplona / Navarra / ES-NA. */
export type Locality = { city?: string; region?: string; iso?: string };

export function distanceKm(a: Spot, b: Spot) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

const localities = new Map<string, Locality | null>();

export async function reverseGeocode(lat: number, lon: number): Promise<Locality | null> {
  // ~1 km grid, so nearby points share a cache entry.
  const key = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  if (localities.has(key)) return localities.get(key) ?? null;
  const [la, lo] = key.split(",");
  try {
    const res = await fetch(
      `${NOMINATIM}/reverse?format=jsonv2&zoom=10&addressdetails=1&accept-language=es&lat=${la}&lon=${lo}`,
      { headers: HEADERS, next: { revalidate: 30 * 86400 }, signal: AbortSignal.timeout(5000) },
    );
    if (!res.ok) return null;
    const body = (await res.json()) as { address?: Record<string, string> };
    const a = body.address ?? {};
    const out: Locality = {
      city: a.city ?? a.town ?? a.village ?? a.municipality ?? a.county,
      region: a.state ?? a.province,
      iso: a["ISO3166-2-lvl4"] ?? a["ISO3166-2-lvl6"],
    };
    localities.set(key, out);
    return out;
  } catch {
    return null;
  }
}

export type AddressResult = { name: string; detail: string; lat: number; lon: number };

/** Streets, landmarks and towns, for picking the ends of a route. */
export async function searchAddresses(q: string): Promise<AddressResult[]> {
  const params = new URLSearchParams({ q, format: "jsonv2", limit: "6", addressdetails: "1", "accept-language": "es" });
  const res = await fetch(`${NOMINATIM}/search?${params}`, {
    headers: HEADERS,
    next: { revalidate: 7 * 86400 },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return [];
  const body = (await res.json()) as {
    name?: string;
    display_name: string;
    lat: string;
    lon: string;
    address?: Record<string, string>;
  }[];
  const seen = new Set<string>();
  return body.flatMap((r) => {
    const a = r.address ?? {};
    const street = a.road ? [a.road, a.house_number].filter(Boolean).join(" ") : "";
    const town = a.city ?? a.town ?? a.village ?? a.municipality ?? "";
    const name = r.name || street || town || r.display_name.split(",")[0];
    const detail = [street && street !== name ? street : "", town && town !== name ? town : "", a.state]
      .filter(Boolean)
      .join(", ");
    // Long streets come back as several segments with the same label.
    if (seen.has(`${name}|${detail}`)) return [];
    seen.add(`${name}|${detail}`);
    return [{ name, detail, lat: Number(r.lat), lon: Number(r.lon) }];
  });
}
