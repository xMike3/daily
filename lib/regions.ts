import { distanceKm } from "./geo";
import type { Area } from "./place";

// Local papers for places with a good set of feeds. Anywhere else, local
// news falls back to a Google News search for the city's name.
//
// `site` means the paper doesn't serve its RSS to apps, so its stories come
// from what Google News has indexed for that domain instead.

export type LocalSource = { name: string; url?: string; site?: string };

export type Region = {
  id: string;
  name: string;
  /** Matches city or region names from geocoding (Spanish or English). */
  names: RegExp;
  /** ISO 3166-2 codes, as sent by Vercel's IP lookup. */
  iso: string[];
  /** Used only when a place comes with no names at all. */
  center: { lat: number; lon: number };
  km: number;
  sources: LocalSource[];
};

export const REGIONS: Region[] = [
  {
    id: "navarra",
    name: "Navarra",
    names: /navarr|nafarroa|pamplona|iru[ñn]a/i,
    iso: ["ES-NA", "ES-NC"],
    center: { lat: 42.7, lon: -1.65 },
    km: 85,
    sources: [
      { name: "Diario de Navarra", url: "https://www.diariodenavarra.es/rss/navarra.xml" },
      { name: "Noticias de Navarra", site: "noticiasdenavarra.com" },
      { name: "Navarra.com", url: "https://navarra.okdiario.com/rss/" },
    ],
  },
  {
    id: "madrid",
    name: "Madrid",
    names: /madrid/i,
    iso: ["ES-MD", "ES-M"],
    center: { lat: 40.42, lon: -3.7 },
    km: 60,
    sources: [
      { name: "Madridiario", url: "https://www.madridiario.es/rss/ultimasNoticias/" },
      { name: "El País Madrid", url: "https://feeds.elpais.com/mrss-s/list/ep/site/elpais.com/section/espana/subsection/madrid" },
      { name: "20minutos Madrid", url: "https://www.20minutos.es/rss/madrid/" },
    ],
  },
];

export function regionFor(area: Area): Region | undefined {
  const named = [area.city, area.region].filter(Boolean) as string[];
  const byName = REGIONS.find(
    (r) => named.some((n) => r.names.test(n)) || (area.iso !== undefined && r.iso.includes(area.iso)),
  );
  if (byName || named.length > 0 || area.iso) return byName;
  return REGIONS.find((r) => distanceKm(area, r.center) <= r.km);
}
