import { NextResponse, type NextRequest } from "next/server";
import { getInbox } from "@/lib/email";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function GET(req: NextRequest) {
  return NextResponse.json(await getInbox(req.nextUrl.searchParams.has("fresh")));
}
