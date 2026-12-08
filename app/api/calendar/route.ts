import { NextResponse, type NextRequest } from "next/server";
import { getEvents } from "@/lib/calendar";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const from = new Date(sp.get("from") ?? "");
  const to = new Date(sp.get("to") ?? "");
  if (Number.isNaN(+from) || Number.isNaN(+to) || to <= from || +to - +from > 7 * 86_400_000) {
    return NextResponse.json({ status: "error", message: "Bad date range." }, { status: 400 });
  }
  try {
    return NextResponse.json(await getEvents(from, to));
  } catch {
    return NextResponse.json({ status: "error", message: "Couldn't read your calendar right now." });
  }
}
