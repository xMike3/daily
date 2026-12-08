import { NextResponse, type NextRequest } from "next/server";
import { setWatched, wikiToken } from "@/lib/wiki";

export const dynamic = "force-dynamic";

// { title, on } adds a page to your Wikipedia watchlist, or takes it off.
export async function POST(req: NextRequest) {
  if (!wikiToken()) return NextResponse.json({ error: "Connect Wikipedia in Settings first." }, { status: 409 });
  const body = (await req.json().catch(() => null)) as { title?: unknown; on?: unknown } | null;
  if (typeof body?.title !== "string" || !body.title.trim() || body.title.length > 255 || typeof body.on !== "boolean") {
    return NextResponse.json({ error: "That page wasn't understood." }, { status: 400 });
  }
  try {
    await setWatched(body.title, body.on);
    return NextResponse.json({ ok: true, watched: body.on });
  } catch {
    return NextResponse.json({ error: "Wikipedia didn't accept that. Check the token in Settings." }, { status: 502 });
  }
}
