"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { JournalEntry, Source } from "@/lib/types";
import { time } from "./format";

// The logbook: one page per day. Saves itself a moment after you stop
// typing, keeps an unsent copy on the device so nothing is lost offline,
// and sends it on its way if you switch apps mid-sentence.

const PROMPTS = ["Today I…", "A good moment:", "Something I learned:", "I'm grateful for", "Tomorrow I want to"];

type Status = "idle" | "saving" | "saved" | "waiting";

export function Journal({ today }: { today: string }) {
  return (
    <section className="section s-journal optional" aria-labelledby="journal-h">
      <h2 id="journal-h">
        Logbook
        <Link href="/journal" className="aside">
          Past entries
        </Link>
      </h2>
      <JournalEditor day={today} />
    </section>
  );
}

export function JournalEditor({ day, onSaved, autoFocus }: { day: string; onSaved?: () => void; autoFocus?: boolean }) {
  const [text, setText] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [status, setStatus] = useState<Status>("idle");
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const latest = useRef("");
  const pending = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const draftKey = `daily:journal:${day}`;
  // Kept in a ref so a new callback from the parent doesn't reload the page.
  const onSavedRef = useRef(onSaved);
  useEffect(() => {
    onSavedRef.current = onSaved;
  }, [onSaved]);

  const save = useCallback(
    async (value: string, keepalive = false) => {
      if (timer.current) clearTimeout(timer.current);
      setStatus("saving");
      try {
        const res = await fetch("/api/journal", {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ day, text: value }),
          keepalive,
        });
        if (res.status === 401) {
          window.location.href = "/login";
          return;
        }
        if (!res.ok) throw new Error(String(res.status));
        const body = (await res.json()) as Source<JournalEntry | null>;
        // Typed more while this was on its way? The next save covers it.
        if (latest.current === value) {
          pending.current = false;
          try {
            localStorage.removeItem(draftKey);
          } catch {}
        }
        setSavedAt(body.status === "ok" && body.data ? body.data.updatedAt : new Date().toISOString());
        setStatus("saved");
        onSavedRef.current?.();
      } catch {
        setStatus("waiting");
        timer.current = setTimeout(() => save(latest.current), 8000);
      }
    },
    [day, draftKey],
  );

  // Load the day's page; an unsent copy newer than the saved one wins.
  useEffect(() => {
    let alive = true;
    setLoaded(false);
    let draft: { text: string; at: string } | null = null;
    try {
      draft = JSON.parse(localStorage.getItem(draftKey) ?? "null");
    } catch {}
    fetch(`/api/journal?day=${day}`, { cache: "no-store" })
      .then((res) => {
        if (res.status === 401) window.location.href = "/login";
        return res.json() as Promise<Source<JournalEntry | null>>;
      })
      .then((body) => {
        if (!alive) return;
        const saved = body.status === "ok" ? body.data : null;
        if (draft && (!saved || draft.at > saved.updatedAt)) {
          latest.current = draft.text;
          setText(draft.text);
          pending.current = true;
          save(draft.text);
        } else {
          latest.current = saved?.text ?? "";
          setText(saved?.text ?? "");
          setSavedAt(saved?.updatedAt ?? null);
        }
        setLoaded(true);
      })
      .catch(() => {
        if (!alive) return;
        if (draft) {
          latest.current = draft.text;
          setText(draft.text);
          pending.current = true;
          setStatus("waiting");
        }
        setLoaded(true);
      });
    return () => {
      alive = false;
    };
  }, [day, draftKey, save]);

  // Leaving the app mid-sentence: send what's there right away.
  useEffect(() => {
    const flush = () => {
      if (document.visibilityState === "hidden" && pending.current) save(latest.current, true);
    };
    document.addEventListener("visibilitychange", flush);
    return () => {
      document.removeEventListener("visibilitychange", flush);
      if (timer.current) clearTimeout(timer.current);
    };
  }, [save]);

  // Grow with the writing instead of scrolling inside a box.
  useEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [text, loaded]);

  const change = (value: string) => {
    latest.current = value;
    pending.current = true;
    setText(value);
    setStatus("idle");
    try {
      localStorage.setItem(draftKey, JSON.stringify({ text: value, at: new Date().toISOString() }));
    } catch {}
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => save(latest.current), 1200);
  };

  const addPrompt = (p: string) => {
    const base = latest.current.replace(/\s+$/, "");
    const next = `${base}${base ? "\n\n" : ""}${p} `;
    change(next);
    requestAnimationFrame(() => {
      const el = area.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(next.length, next.length);
    });
  };

  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const date = new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });

  return (
    <div className="log">
      <div className="log-paper">
        <textarea
          ref={area}
          value={text}
          onChange={(e) => change(e.target.value)}
          placeholder={loaded ? "What happened today? What's on your mind?" : "Opening your logbook…"}
          disabled={!loaded}
          aria-label={`Logbook entry for ${date}`}
          maxLength={20_000}
          rows={5}
          autoFocus={autoFocus}
        />
      </div>
      <div className="log-foot">
        <div className="log-prompts" aria-label="Ways to start">
          {PROMPTS.map((p) => (
            <button key={p} type="button" className="log-prompt" onClick={() => addPrompt(p)} disabled={!loaded}>
              {p}
            </button>
          ))}
        </div>
        <p className="log-status" aria-live="polite">
          {words > 0 && <span>{words === 1 ? "1 word" : `${words} words`}</span>}
          <span>
            {status === "saving"
              ? "Saving…"
              : status === "waiting"
                ? "Kept on this device, will save when online"
                : savedAt
                  ? `Saved at ${time(savedAt)}`
                  : ""}
          </span>
        </p>
      </div>
    </div>
  );
}
