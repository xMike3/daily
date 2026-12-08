import { NextResponse, type NextRequest } from "next/server";
import { isDemo } from "@/lib/demo";
import { demoRecs } from "@/lib/demoMusic";
import { getSpotify, spotifyConfigured, spotifyProblem } from "@/lib/spotify";
import { genreRecs } from "@/lib/music";
import type { GenreRec, Source } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function GET(req: NextRequest) {
  const qs = req.nextUrl.searchParams;
  const day = /^\d{4}-\d{2}-\d{2}$/.test(qs.get("day") ?? "") ? qs.get("day")! : new Date().toISOString().slice(0, 10);
  const round = Math.min(Math.max(Number(qs.get("round")) || 0, 0), 20);
  const reply = (body: Source<GenreRec[]>) => NextResponse.json(body);
  if (isDemo() && !(await getSpotify())) return reply({ status: "ok", data: demoRecs() });
  if (!spotifyConfigured() || !(await getSpotify())) return reply({ status: "setup", message: "Connect Spotify in Settings first." });
  try {
    return reply({ status: "ok", data: await genreRecs(day, round) });
  } catch (err) {
    return reply({ status: "error", message: spotifyProblem(err) });
  }
}
