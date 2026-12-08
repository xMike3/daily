import type { Metadata } from "next";

export const metadata: Metadata = { title: "Privacy · Daily" };

// Public on purpose: Google's sign-in setup links here.
export default function Privacy() {
  return (
    <main className="login">
      <article className="login-card privacy">
        <img className="login-mark" src="/icons/icon.svg" alt="" width={64} height={64} />
        <h1>Privacy</h1>
        <p>Daily is a personal briefing app with a single user: the person who runs it. It isn&apos;t offered to anyone else.</p>
        <p>
          When you connect a Google account, Daily reads the subject, sender and date of unread Gmail messages and the
          events on your calendars, read-only. It never sends, changes, deletes or marks anything as read.
        </p>
        <p>
          Sign-in tokens, settings, check-ins and diary entries are stored in the owner&apos;s own database. Nothing is
          sold, shared or used for advertising, and Google user data is not used to train any model.
        </p>
        <p>Disconnect an account at any time in Settings, or remove access at myaccount.google.com/permissions.</p>
      </article>
    </main>
  );
}
