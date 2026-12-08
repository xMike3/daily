import { NextResponse, type NextRequest } from "next/server";
import { getEntry, JOURNAL_MAX, listEntries, saveEntry } from "@/lib/journal";

export const dynamic = "force-dynamic";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

// GET ?day=YYYY-MM-DD   one entry (or null)
// GET ?before=…&limit=… newest entries first
// PUT { day, text }     save; blank text deletes
export async function GET(req: NextRequest) {
  const qs = req.nextUrl.searchParams;
  const day = qs.get("day");
  try {
    if (day !== null) {
      if (!DAY.test(day)) return NextResponse.json({ error: "Bad day." }, { status: 400 });
      return NextResponse.json({ status: "ok", data: await getEntry(day) });
    }
    const before = qs.get("before");
    const limit = Math.min(100, Math.max(1, Number(qs.get("limit")) || 30));
    return NextResponse.json({
      status: "ok",
      data: await listEntries(limit, before && DAY.test(before) ? before : undefined),
    });
  } catch {
    return NextResponse.json({ status: "error", message: "Couldn't open your journal right now." });
  }
}

export async function PUT(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as { day?: unknown; text?: unknown } | null;
  if (typeof body?.day !== "string" || !DAY.test(body.day) || typeof body.text !== "string" || body.text.length > JOURNAL_MAX) {
    return NextResponse.json({ error: "That entry wasn't understood." }, { status: 400 });
  }
  try {
    return NextResponse.json({ status: "ok", data: await saveEntry(body.day, body.text) });
  } catch {
    return NextResponse.json({ error: "Couldn't save right now." }, { status: 503 });
  }
}
