import { NextResponse, type NextRequest } from "next/server";
import { searchPlaces } from "@/lib/weather";
import { searchAddresses } from "@/lib/geo";

// ?q=…            cities, for the weather location (fine to call as you type)
// ?q=…&kind=address  streets and landmarks, for routes (call on submit only)
export async function GET(req: NextRequest) {
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim();
  if (q.length < 2 || q.length > 120) return NextResponse.json({ results: [] });
  try {
    const results = req.nextUrl.searchParams.get("kind") === "address" ? await searchAddresses(q) : await searchPlaces(q);
    return NextResponse.json({ results });
  } catch {
    return NextResponse.json({ results: [] });
  }
}
