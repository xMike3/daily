import { NextResponse, type NextRequest } from "next/server";
import { loadState } from "@/lib/store";
import { deviceSpot } from "@/lib/place";
import { getTrips } from "@/lib/traffic";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const { settings } = await loadState();
  if (settings.routes.length === 0) return NextResponse.json({ status: "ok", data: { trips: [], live: false } });
  // Direction follows the device when it shares its location, else the saved city.
  const here = deviceSpot(req) ?? settings.location;
  return NextResponse.json({ status: "ok", data: await getTrips(settings.routes, here) });
}
