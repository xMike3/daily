import { NextResponse, type NextRequest } from "next/server";
import { isDemo } from "@/lib/demo";
import { demoMusic } from "@/lib/demoMusic";
import { getSpotify, spotifyConfigured, spotifyProblem } from "@/lib/spotify";
import { cronKey, musicData, validTz } from "@/lib/music";
import type { MusicData, MusicRange, Source } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const RANGES: MusicRange[] = ["today", "week", "month"];

export async function GET(req: NextRequest) {
  const qs = req.nextUrl.searchParams;
  const range = RANGES.find((r) => r === qs.get("range")) ?? "today";
  const reply = (body: Source<MusicData>) => NextResponse.json(body);

  if (isDemo() && !(await getSpotify())) return reply({ status: "ok", data: demoMusic(range, validTz(qs.get("tz"))) });
  if (!spotifyConfigured()) return reply({ status: "setup", message: "Spotify isn't set up yet. The steps are in Settings." });
  const link = await getSpotify();
  if (!link) return reply({ status: "setup", message: "Connect Spotify in Settings to see what you've been listening to." });
  try {
    const [data] = await Promise.all([musicData(range, validTz(qs.get("tz"))), cronKey().catch(() => "")]);
    return reply({ status: "ok", data });
  } catch (err) {
    return reply({ status: "error", message: spotifyProblem(err) });
  }
}
