import { NextResponse, type NextRequest } from "next/server";
import { checkPassword, createSession, SESSION_COOKIE, SESSION_DAYS } from "@/lib/auth";

export async function POST(req: NextRequest) {
  const form = await req.formData().catch(() => null);
  const password = String(form?.get("password") ?? "");

  if (!(await checkPassword(password))) {
    // A short pause makes guessing slow without bothering a real person.
    await new Promise((r) => setTimeout(r, 800));
    return NextResponse.redirect(new URL("/login?wrong=1", req.url), 303);
  }

  const res = NextResponse.redirect(new URL("/", req.url), 303);
  res.cookies.set(SESSION_COOKIE, await createSession(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  });
  return res;
}
