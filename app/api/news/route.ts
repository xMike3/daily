import { NextResponse, type NextRequest } from "next/server";
import { loadState } from "@/lib/store";
import { resolveArea } from "@/lib/place";
import { getNews } from "@/lib/news";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const { settings } = await loadState();
  try {
    return NextResponse.json(await getNews(settings, await resolveArea(settings.location, req)));
  } catch {
    return NextResponse.json({ status: "error", message: "Couldn't load headlines right now. They'll refresh soon." });
  }
}
