import { NextResponse, type NextRequest } from "next/server";
import { connectAccount, googleConfigured } from "@/lib/google";

export const dynamic = "force-dynamic";

const STATE_COOKIE = "g_state";

// Google sends people back here after they pick an account and allow access.
export async function GET(req: NextRequest) {
  const qs = req.nextUrl.searchParams;
  const back = (result: string) => {
    const res = NextResponse.redirect(new URL(`/settings?google=${result}#connections`, req.url));
    res.cookies.set(STATE_COOKIE, "", { path: "/api/google", maxAge: 0 });
    return res;
  };

  if (!googleConfigured()) return back("setup");
  if (qs.get("error")) return back("cancelled");
  const state = qs.get("state");
  const code = qs.get("code");
  if (!state || !code || state !== req.cookies.get(STATE_COOKIE)?.value) return back("expired");

  try {
    await connectAccount(req, code);
    return back("connected");
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    return back(msg === "missing scopes" ? "noaccess" : msg === "too many accounts" ? "full" : "failed");
  }
}
