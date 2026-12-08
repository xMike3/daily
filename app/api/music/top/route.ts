import { NextResponse, type NextRequest } from "next/server";
import { isDemo } from "@/lib/demo";
import { demoTop } from "@/lib/demoMusic";
import { getSpotify, spotifyConfigured, spotifyProblem } from "@/lib/spotify";
import { spotifyTop } from "@/lib/music";
import type { Source, SpotifyTerm, SpotifyTop } from "@/lib/types";

export const dynamic = "force-dynamic";

const TERMS: SpotifyTerm[] = ["short", "medium", "long"];

export async function GET(req: NextRequest) {
  const term = TERMS.find((t) => t === req.nextUrl.searchParams.get("term")) ?? "short";
  const reply = (body: Source<SpotifyTop>) => NextResponse.json(body);
  if (isDemo() && !(await getSpotify())) return reply({ status: "ok", data: demoTop(term) });
  if (!spotifyConfigured() || !(await getSpotify())) return reply({ status: "setup", message: "Connect Spotify in Settings first." });
  try {
    return reply({ status: "ok", data: await spotifyTop(term) });
  } catch (err) {
    return reply({ status: "error", message: spotifyProblem(err) });
  }
}
