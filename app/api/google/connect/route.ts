import { NextResponse, type NextRequest } from "next/server";
import { authUrl, googleConfigured } from "@/lib/google";

export const dynamic = "force-dynamic";

const STATE_COOKIE = "g_state";

// Starts "Sign in with Google". A one-time state value in a short cookie
// proves the answer that comes back belongs to this sign-in.
export async function GET(req: NextRequest) {
  if (!googleConfigured()) return NextResponse.redirect(new URL("/settings?google=setup#connections", req.url));
  const state = Buffer.from(crypto.getRandomValues(new Uint8Array(24))).toString("base64url");
  const res = NextResponse.redirect(authUrl(req, state));
  res.cookies.set(STATE_COOKIE, state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/google",
    maxAge: 600,
  });
  return res;
}
