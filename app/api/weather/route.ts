import { NextResponse, type NextRequest } from "next/server";
import { loadState } from "@/lib/store";
import { resolveArea } from "@/lib/place";
import { getWeather } from "@/lib/weather";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const { settings } = await loadState();
  const area = await resolveArea(settings.location, req);
  if (!area) {
    return NextResponse.json({ status: "setup", message: "Pick your city in Settings to see the weather." });
  }
  try {
    return NextResponse.json(await getWeather({ ...area, approximate: area.source === "ip" }, settings.units));
  } catch {
    return NextResponse.json({ status: "error", message: "The weather service didn't answer. It'll try again shortly." });
  }
}
