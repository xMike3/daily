import type { NextRequest } from "next/server";
import { appOrigin } from "./google";
import { loadDoc, saveDoc } from "./store";

// Spotify: what you listen to, read-only. Authorization Code with PKCE, so
// the app only needs a Client ID (SPOTIFY_CLIENT_ID), no secret. The refresh
// token stays server-side. Two Spotify rules worth knowing (2026): a
// development-mode app only works while its owner has Premium, and a
// sign-in lasts six months before it has to be renewed.

const DOC = "daily:spotify:v1";
const API = "https://api.spotify.com/v1";

export const SPOTIFY_SCOPES = ["user-read-recently-played", "user-top-read", "user-read-currently-playing"];

export type SpotifyLink = {
  userId: string;
  name: string;
  refreshToken: string;
  scopes: string[];
  addedAt: string;
  /** Set when Spotify refused the refresh token (expired or revoked). */
  reconnect?: boolean;
};

export type SpImage = { url: string; width: number | null };
export type SpArtistRef = { id: string; name: string; external_urls?: { spotify?: string } };
export type SpArtist = SpArtistRef & { genres?: string[]; images?: SpImage[] };
export type SpTrack = {
  id: string;
  name: string;
  duration_ms: number;
  artists: SpArtistRef[];
  album: { name: string; images: SpImage[] };
  external_urls: { spotify?: string };
};

export class ReconnectSpotify extends Error {}
export class SpotifyRefused extends Error {}

export function spotifyConfigured() {
  return Boolean(process.env.SPOTIFY_CLIENT_ID?.trim());
}

const clientId = () => process.env.SPOTIFY_CLIENT_ID!.trim();
const redirectUri = (req: NextRequest) => `${appOrigin(req)}/api/spotify/callback`;

export function newVerifier() {
  return Buffer.from(crypto.getRandomValues(new Uint8Array(48))).toString("base64url");
}

export async function spotifyAuthUrl(req: NextRequest, state: string, verifier: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  const p = new URLSearchParams({
    client_id: clientId(),
    response_type: "code",
    redirect_uri: redirectUri(req),
    scope: SPOTIFY_SCOPES.join(" "),
    code_challenge_method: "S256",
    code_challenge: Buffer.from(digest).toString("base64url"),
    state,
  });
  return `https://accounts.spotify.com/authorize?${p}`;
}

export async function getSpotify(): Promise<SpotifyLink | null> {
  return loadDoc<SpotifyLink>(DOC);
}

type TokenBody = {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  error?: string;
};

async function tokenCall(params: Record<string, string>): Promise<{ ok: boolean; body: TokenBody }> {
  const res = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: clientId(), ...params }),
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  return { ok: res.ok, body: (await res.json().catch(() => ({}))) as TokenBody };
}

/** Trades the sign-in code for tokens and remembers the account. */
export async function connectSpotify(req: NextRequest, code: string, verifier: string): Promise<string> {
  const { ok, body } = await tokenCall({
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri(req),
    code_verifier: verifier,
  });
  if (!ok || !body.access_token || !body.refresh_token) throw new Error("token exchange failed");
  token = { value: body.access_token, exp: Date.now() + (body.expires_in ?? 3600) * 1000 };
  const me = await call<{ id: string; display_name?: string | null }>("/me", {}, body.access_token);
  if (!me) throw new Error("no profile");
  const link: SpotifyLink = {
    userId: me.id,
    name: me.display_name || me.id,
    refreshToken: body.refresh_token,
    scopes: body.scope?.split(" ") ?? SPOTIFY_SCOPES,
    addedAt: new Date().toISOString(),
  };
  await saveDoc(DOC, link);
  return link.name;
}

/** Spotify has no revoke endpoint; the app also shows the account page to remove it there. */
export async function disconnectSpotify(): Promise<void> {
  token = null;
  await saveDoc(DOC, null);
}

// ---- access token ----

let token: { value: string; exp: number } | null = null;

async function accessToken(): Promise<string> {
  if (token && token.exp - 60_000 > Date.now()) return token.value;
  const link = await getSpotify();
  if (!link) throw new ReconnectSpotify("not connected");
  if (link.reconnect) throw new ReconnectSpotify("expired");
  const { ok, body } = await tokenCall({ grant_type: "refresh_token", refresh_token: link.refreshToken });
  if (body.error === "invalid_grant") {
    await saveDoc(DOC, { ...link, reconnect: true });
    throw new ReconnectSpotify("expired");
  }
  if (!ok || !body.access_token) throw new Error(`spotify token ${body.error ?? "failed"}`);
  token = { value: body.access_token, exp: Date.now() + (body.expires_in ?? 3600) * 1000 };
  // PKCE refresh tokens can rotate; keep the newest one.
  if (body.refresh_token && body.refresh_token !== link.refreshToken) {
    await saveDoc(DOC, { ...link, refreshToken: body.refresh_token });
  }
  return token.value;
}

/** GET a Web API path. Resolves to null on 204 (nothing playing, say). */
export async function sp<T>(path: string, params: Record<string, string> = {}): Promise<T | null> {
  try {
    return await call<T>(path, params, await accessToken());
  } catch (err) {
    if (!(err instanceof ExpiredToken)) throw err;
    token = null;
    return call<T>(path, params, await accessToken());
  }
}

class ExpiredToken extends Error {}

async function call<T>(path: string, params: Record<string, string>, bearer: string): Promise<T | null> {
  const qs = new URLSearchParams(params).toString();
  const res = await fetch(`${API}${path}${qs ? `?${qs}` : ""}`, {
    headers: { authorization: `Bearer ${bearer}` },
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (res.status === 204) return null;
  if (res.status === 401) throw new ExpiredToken();
  if (res.status === 403) {
    const body = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    throw new SpotifyRefused(body.error?.message ?? "forbidden");
  }
  if (res.status === 429) throw new Error("Spotify asked us to slow down. Try again in a minute.");
  if (!res.ok) throw new Error(`spotify ${res.status}`);
  return (await res.json()) as T;
}

/** Plain words for whatever went wrong talking to Spotify. */
export function spotifyProblem(err: unknown): string {
  if (err instanceof ReconnectSpotify) {
    return err.message === "not connected"
      ? "Spotify isn't connected yet."
      : "Spotify sign-ins last six months. Connect Spotify again in Settings.";
  }
  if (err instanceof SpotifyRefused) {
    return /premium/i.test(err.message)
      ? "Spotify only opens listening data to personal apps whose owner has Premium."
      : "Spotify refused the request. Check the app's user list in your Spotify developer dashboard.";
  }
  return err instanceof Error && err.message.startsWith("Spotify")
    ? err.message
    : "Couldn't reach Spotify. Try again in a minute.";
}

export function bestImage(images: SpImage[] | undefined, want = 160): string | null {
  if (!images?.length) return null;
  const sorted = [...images].sort((a, b) => (a.width ?? 0) - (b.width ?? 0));
  return (sorted.find((i) => (i.width ?? 0) >= want) ?? sorted[sorted.length - 1]).url;
}
