// Single-user password gate. The session cookie is `<expiry>.<hmac>`, signed
// with SESSION_SECRET (falls back to the password) so changing either one
// signs every device out.

export const SESSION_COOKIE = "daily_session";
export const SESSION_DAYS = 90;

export type AuthMode = "open" | "password" | "misconfigured";

export function authMode(): AuthMode {
  if (process.env.APP_PASSWORD) return "password";
  // Never serve someone's inbox publicly just because a variable was missed.
  return process.env.NODE_ENV === "production" ? "misconfigured" : "open";
}

function secret() {
  return `${process.env.SESSION_SECRET ?? ""}|${process.env.APP_PASSWORD ?? ""}`;
}

const enc = new TextEncoder();

async function sign(message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret()),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(message)));
  return btoa(String.fromCharCode(...sig)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function createSession(): Promise<string> {
  const exp = Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000;
  return `${exp}.${await sign(`session:${exp}`)}`;
}

export async function verifySession(token: string | undefined): Promise<boolean> {
  if (!token) return false;
  const [exp, sig] = token.split(".");
  if (!exp || !sig || !(Number(exp) > Date.now())) return false;
  return safeEqual(sig, await sign(`session:${exp}`));
}

export async function checkPassword(input: string): Promise<boolean> {
  const expected = process.env.APP_PASSWORD;
  if (!expected) return false;
  // Compare digests so the timing doesn't leak the password length.
  const [a, b] = await Promise.all([digest(input), digest(expected)]);
  return safeEqual(a, b);
}

async function digest(s: string) {
  const buf = new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(s)));
  return Array.from(buf, (x) => x.toString(16).padStart(2, "0")).join("");
}
