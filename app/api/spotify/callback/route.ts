import { NextResponse, type NextRequest } from "next/server";
import { connectSpotify, spotifyConfigured } from "@/lib/spotify";
import { cronKey, syncListens } from "@/lib/music";

export const dynamic = "force-dynamic";

const COOKIE = "sp_auth";

// Spotify sends people back here after they allow access.
export async function GET(req: NextRequest) {
  const qs = req.nextUrl.searchParams;
  const back = (path: string) => {
    const res = NextResponse.redirect(new URL(path, req.url));
    res.cookies.set(COOKIE, "", { path: "/api/spotify", maxAge: 0 });
    return res;
  };
  const fail = (result: string) => back(`/settings?spotify=${result}#spotify`);

  if (!spotifyConfigured()) return fail("setup");
  if (qs.get("error")) return fail("cancelled");
  const [state, verifier] = (req.cookies.get(COOKIE)?.value ?? "").split(".");
  const code = qs.get("code");
  if (!code || !state || !verifier || qs.get("state") !== state) return fail("expired");

  try {
    await connectSpotify(req, code, verifier);
  } catch {
    return fail("failed");
  }
  // First copy of your plays, and the key the cron job will use.
  await Promise.all([syncListens(true).catch(() => 0), cronKey().catch(() => "")]);
  return back("/music?spotify=connected");
}
