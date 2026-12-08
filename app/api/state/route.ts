import { NextResponse, type NextRequest } from "next/server";
import { applyAction, localDay, prune } from "@/lib/state";
import { parseAction } from "@/lib/validate";
import { loadState, storageKind, updateState } from "@/lib/store";
import { calendarUrls } from "@/lib/calendar";
import { emailConfigured } from "@/lib/email";
import { isDemo } from "@/lib/demo";
import { authMode } from "@/lib/auth";
import { trafficConfigured } from "@/lib/traffic";
import { CALENDAR_SCOPE, GMAIL_SCOPE, googleConfigured, listAccounts } from "@/lib/google";
import { wikiUser } from "@/lib/wiki";
import { getSpotify, spotifyConfigured } from "@/lib/spotify";
import type { Meta } from "@/lib/types";

export const dynamic = "force-dynamic";

async function meta(): Promise<Meta> {
  const [accounts, wikipedia, spotify] = await Promise.all([
    listAccounts().catch(() => []),
    wikiUser(),
    getSpotify().catch(() => null),
  ]);
  return {
    storage: storageKind(),
    calendar: calendarUrls().length > 0,
    email: emailConfigured(),
    demo: isDemo(),
    auth: authMode(),
    traffic: trafficConfigured(),
    google: {
      ready: googleConfigured(),
      accounts: accounts.map((a) => ({ email: a.email, gmail: a.scopes.includes(GMAIL_SCOPE), calendar: a.scopes.includes(CALENDAR_SCOPE) })),
    },
    wikipedia,
    spotify: { ready: spotifyConfigured(), user: spotify?.name ?? null, reconnect: Boolean(spotify?.reconnect) },
  };
}

export async function GET() {
  const [state, info] = await Promise.all([loadState(), meta()]);
  return NextResponse.json({ state, meta: info });
}

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as { action?: unknown; today?: unknown } | null;
  const action = parseAction(body?.action);
  if (!action) return NextResponse.json({ error: "That change wasn't understood." }, { status: 400 });
  const today = typeof body?.today === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.today) ? body.today : localDay();

  const next = await updateState((s) => {
    const updated = applyAction(s, action);
    if (updated.settings.dayStart >= updated.settings.dayEnd) return null;
    return prune(updated, today);
  });
  if (!next) return NextResponse.json({ error: "The day has to start before it ends." }, { status: 400 });
  return NextResponse.json({ state: next });
}
