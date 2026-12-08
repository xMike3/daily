"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { localDay } from "@/lib/state";
import type { JournalEntry, Source } from "@/lib/types";
import { JournalEditor } from "./Journal";

const PAGE = 20;

export default function JournalPage() {
  const today = localDay();
  const [entries, setEntries] = useState<JournalEntry[] | null>(null);
  const [more, setMore] = useState(false);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<string | null>(null);

  const load = useCallback(async (before?: string) => {
    try {
      const res = await fetch(`/api/journal?limit=${PAGE}${before ? `&before=${before}` : ""}`, { cache: "no-store" });
      if (res.status === 401) {
        window.location.href = "/login";
        return;
      }
      const body = (await res.json()) as Source<JournalEntry[]>;
      if (body.status !== "ok") return setError(body.status === "error" ? body.message : "");
      setError("");
      setMore(body.data.length === PAGE);
      setEntries((prev) => (before && prev ? [...prev, ...body.data] : body.data));
    } catch {
      setError("You're offline. Your entries show up when you're back.");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const past = (entries ?? []).filter((e) => e.day !== today);

  return (
    <main className="page page-narrow">
      <Link href="/" className="back">
        Back to today
      </Link>
      <h1 className="hello">Logbook</h1>
      <p className="summary">One page a day, saved to your own storage and synced to your other devices.</p>

      <section className="section" aria-labelledby="today-h">
        <h2 id="today-h">{longDate(today)}</h2>
        <JournalEditor day={today} />
      </section>

      {error && <p className="empty">{error}</p>}
      {entries === null && !error && <p className="empty is-loading">Opening past entries…</p>}
      {entries !== null && past.length === 0 && <p className="empty">Past days will collect here as you write.</p>}

      <ol className="log-list">
        {past.map((e) => (
          <li key={e.day} className="log-entry">
            <div className="log-entry-head">
              <h2>{longDate(e.day)}</h2>
              {editing !== e.day && (
                <button type="button" className="btn btn-quiet" onClick={() => setEditing(e.day)}>
                  Edit
                </button>
              )}
            </div>
            {editing === e.day ? (
              <>
                <JournalEditor day={e.day} autoFocus />
                <button
                  type="button"
                  className="btn btn-quiet"
                  onClick={() => {
                    setEditing(null);
                    load();
                  }}
                >
                  Done
                </button>
              </>
            ) : (
              <p className="log-text">{e.text}</p>
            )}
          </li>
        ))}
      </ol>
      {more && (
        <button type="button" className="btn btn-quiet" onClick={() => load(entries?.at(-1)?.day)}>
          Older entries
        </button>
      )}
    </main>
  );
}

function longDate(day: string) {
  return new Date(`${day}T12:00:00`).toLocaleDateString(undefined, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}
