import { NextResponse, type NextRequest } from "next/server";
import { loadState } from "@/lib/store";
import { getFacts } from "@/lib/facts";

export const dynamic = "force-dynamic";

// ?day=YYYY-MM-DD&more=N — same notes all day; "more" deals a fresh hand.
export async function GET(req: NextRequest) {
  const qs = req.nextUrl.searchParams;
  const day = /^\d{4}-\d{2}-\d{2}$/.test(qs.get("day") ?? "") ? qs.get("day")! : new Date().toISOString().slice(0, 10);
  const more = Math.min(999, Math.max(0, Number(qs.get("more")) || 0));
  const { settings } = await loadState();
  try {
    return NextResponse.json(await getFacts(settings.factTopics, `${day}-${more}`));
  } catch {
    return NextResponse.json({ status: "error", message: "Wikipedia didn't answer. Try again in a bit." });
  }
}
