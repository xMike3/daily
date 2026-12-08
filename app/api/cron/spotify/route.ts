import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { getSpotify, spotifyConfigured } from "@/lib/spotify";
import { cronKey, syncListens } from "@/lib/music";
import { db } from "@/lib/store";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Called by the Supabase cron job every 20 minutes (and by Vercel cron if
// CRON_SECRET is set) so plays get saved before Spotify forgets them.
// Public path, so it checks its own key and says nothing else.
export async function POST(req: NextRequest) {
  if (!(await allowed(req))) return NextResponse.json({ ok: false }, { status: 401 });
  if (!spotifyConfigured() || !db() || !(await getSpotify())) return NextResponse.json({ ok: true, added: 0 });
  try {
    return NextResponse.json({ ok: true, added: await syncListens(true) });
  } catch {
    return NextResponse.json({ ok: false }, { status: 502 });
  }
}

export const GET = POST;

async function allowed(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret && same(req.headers.get("authorization") ?? "", `Bearer ${secret}`)) return true;
  const given = req.headers.get("x-cron-key") ?? "";
  if (!given || !db()) return false;
  return same(given, await cronKey().catch(() => ""));
}

function same(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y);
}
