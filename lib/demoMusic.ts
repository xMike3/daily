import { localParts, shiftDay, summarize } from "./music";
import type { GenreRec, Listen, MusicData, MusicRange, SpotifyTerm, SpotifyTop } from "./types";

// DEMO=1 sample listening, so the music page can be previewed before Spotify
// is connected. About a month of plays, mostly in the evening.

const ARTISTS = [
  { id: "d1", name: "Rosalía", genres: ["flamenco pop", "latin pop"] },
  { id: "d2", name: "Bon Iver", genres: ["indie folk", "chamber pop"] },
  { id: "d3", name: "Nils Frahm", genres: ["neoclassical", "ambient"] },
  { id: "d4", name: "Khruangbin", genres: ["psychedelic soul", "funk"] },
  { id: "d5", name: "Vetusta Morla", genres: ["spanish indie", "indie rock"] },
  { id: "d6", name: "A local band", genres: [] as string[] },
];
const TRACKS = ["Bizcochito", "Holocene", "Says", "Maria También", "Copenhague", "Saoko", "Re: Stacks", "Late Night Tales"];

export function demoMusic(range: MusicRange, tz: string): MusicData {
  const parts = localParts(tz);
  const today = parts(new Date()).day;
  const firstDay = shiftDay(today, -({ today: 1, week: 7, month: 30 }[range] - 1));
  const listens: Listen[] = [];
  let seed = 7;
  const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
  for (let d = 0; d < 30; d++) {
    const count = d % 6 === 4 ? 0 : 4 + Math.floor(rnd() * 9);
    for (let i = 0; i < count; i++) {
      const hour = [8, 9, 13, 18, 19, 20, 21, 21, 22, 22, 23][Math.floor(rnd() * 11)];
      const at = new Date();
      at.setDate(at.getDate() - d);
      at.setHours(hour, Math.floor(rnd() * 60), 0, 0);
      if (at.getTime() > Date.now()) continue;
      const a = ARTISTS[(d + i * 3) % (d < 3 ? 6 : 5)];
      const t = (d + i) % TRACKS.length;
      listens.push({
        at: at.toISOString(),
        trackId: `t${t}`,
        track: TRACKS[t],
        artists: [{ id: a.id, name: a.name }],
        album: "",
        image: null,
        ms: 180_000 + Math.floor(rnd() * 90_000),
        url: "https://open.spotify.com",
      });
    }
  }
  listens.sort((a, b) => b.at.localeCompare(a.at));
  const inRange = listens.filter((l) => parts(new Date(l.at)).day >= firstDay);
  const info = new Map(ARTISTS.map((a) => [a.id, { ...a, image: null }]));
  const firstSeen = new Map(ARTISTS.map((a, i) => [a.id, new Date(Date.now() - (i === 5 ? 2 : 40) * 86_400_000).toISOString()]));
  const activeDays = [...new Set(listens.map((l) => parts(new Date(l.at)).day))];
  const since = new Date(Date.now() - 40 * 86_400_000).toISOString();
  return {
    history: true,
    summary: summarize({ range, listens: inRange, info, parts, firstDay, today, firstSeen, activeDays, since }),
    now: {
      track: "Holocene",
      artists: "Bon Iver",
      image: null,
      url: "https://open.spotify.com",
      playing: true,
      progressMs: 90_000,
      durationMs: 337_000,
    },
  };
}

export function demoTop(term: SpotifyTerm): SpotifyTop {
  const order = term === "short" ? [1, 0, 2, 3, 4] : term === "medium" ? [0, 1, 3, 2, 4] : [4, 0, 1, 3, 2];
  return {
    term,
    artists: order.map((i, r) => ({
      id: ARTISTS[i].id,
      name: ARTISTS[i].name,
      image: null,
      url: "https://open.spotify.com",
      plays: 5 - r,
      minutes: 0,
    })),
    tracks: TRACKS.slice(0, 6).map((name, r) => ({
      id: `t${r}`,
      name,
      artists: ARTISTS[order[r % 5]].name,
      image: null,
      url: "https://open.spotify.com",
      plays: 6 - r,
    })),
    genres: [
      { genre: "indie folk", share: 0.24 },
      { genre: "flamenco pop", share: 0.2 },
      { genre: "neoclassical", share: 0.16 },
      { genre: "psychedelic soul", share: 0.14 },
      { genre: "spanish indie", share: 0.14 },
      { genre: "ambient", share: 0.12 },
    ],
  };
}

export function demoRecs(): GenreRec[] {
  const rec = (genre: string, near: string[], names: string[]): GenreRec => ({
    genre,
    near,
    artists: names.map((name, i) => ({ id: `${genre}-${i}`, name, image: null, url: "https://open.spotify.com" })),
    searchUrl: `https://open.spotify.com/search/${encodeURIComponent(genre)}`,
  });
  return [
    rec("new flamenco", ["flamenco pop", "latin pop"], ["Niño de Elche", "Sílvia Pérez Cruz", "María José Llergo"]),
    rec("chamber folk", ["indie folk", "chamber pop"], ["Julia Holter", "Andrew Bird", "Agnes Obel"]),
    rec("modern classical", ["neoclassical", "ambient"], ["Ólafur Arnalds", "Hania Rani", "Max Richter"]),
    rec("thai funk", ["psychedelic soul", "funk"], ["Paradise Bangkok", "Elephant Gym", "Hermanos Gutiérrez"]),
  ];
}
