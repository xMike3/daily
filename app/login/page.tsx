import type { Metadata } from "next";

export const metadata: Metadata = { title: "Sign in · Daily" };

export default async function Login({ searchParams }: { searchParams: Promise<{ wrong?: string }> }) {
  const { wrong } = await searchParams;
  return (
    <main className="login">
      <form className="login-card" method="post" action="/api/login">
        {/* The app icon: a brass astrolabe counting down. */}
        <img className="login-mark" src="/icons/icon.svg" alt="" width={64} height={64} />
        <h1>Your logbook is ready</h1>
        <label htmlFor="password">Password</label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          autoFocus
          aria-describedby={wrong ? "login-error" : undefined}
        />
        {wrong && (
          <p id="login-error" className="login-error" role="alert">
            That password didn&apos;t match. Try again.
          </p>
        )}
        <button type="submit" className="btn btn-accent btn-block">
          Open my day
        </button>
      </form>
    </main>
  );
}
