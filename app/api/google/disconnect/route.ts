import { NextResponse, type NextRequest } from "next/server";
import { disconnectAccount } from "@/lib/google";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as { email?: unknown } | null;
  if (typeof body?.email !== "string" || body.email.length > 200) {
    return NextResponse.json({ error: "Which account?" }, { status: 400 });
  }
  await disconnectAccount(body.email.toLowerCase());
  return NextResponse.json({ ok: true });
}
