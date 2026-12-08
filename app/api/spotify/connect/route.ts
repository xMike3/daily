import { NextResponse, type NextRequest } from "next/server";
import { newVerifier, spotifyAuthUrl, spotifyConfigured } from "@/lib/spotify";

export const dynamic = "force-dynamic";

const COOKIE = "sp_auth";

// Starts "Connect Spotify". The state and PKCE verifier ride in a short,
// http-only cookie so the answer can be matched to this sign-in.
export async function GET(req: NextRequest) {
  if (!spotifyConfigured()) return NextResponse.redirect(new URL("/settings?spotify=setup#spotify", req.url));
  const state = Buffer.from(crypto.getRandomValues(new Uint8Array(24))).toString("base64url");
  const verifier = newVerifier();
  const res = NextResponse.redirect(await spotifyAuthUrl(req, state, verifier));
  res.cookies.set(COOKIE, `${state}.${verifier}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/spotify",
    maxAge: 600,
  });
  return res;
}
