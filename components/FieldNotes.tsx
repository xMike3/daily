"use client";

import { useEffect, useState } from "react";
import { Star } from "./Icons";
import { FACT_TOPICS } from "@/lib/topics";
import type { Fact } from "@/lib/types";
import { useSource } from "./hooks";

/** Three short Wikipedia notes from your topics; the same set all day unless you ask for more. */
export function FieldNotes({ today, topics }: { today: string; topics: string[] }) {
  const [more, setMore] = useState(0);
  useEffect(() => setMore(0), [today]);
  const { data } = useSource<Fact[]>(`/api/facts?day=${today}&more=${more}&t=${topics.join(".")}`, 6 * 3_600_000);
  const facts = data?.status === "ok" ? data.data : null;
  // Stars you've tapped this session, ahead of the next refresh.
  const [starred, setStarred] = useState<Record<string, boolean>>({});
  const [starError, setStarError] = useState("");

  const toggleWatch = async (title: string, on: boolean) => {
    setStarred((s) => ({ ...s, [title]: on }));
    setStarError("");
    try {
      const res = await fetch("/api/wiki/watch", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title, on }),
      });
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? "");
    } catch (err) {
      setStarred((s) => ({ ...s, [title]: !on }));
      setStarError(err instanceof Error && err.message ? err.message : "Couldn't reach Wikipedia.");
    }
  };

  return (
    <section className="panel s-facts optional" aria-labelledby="facts-h">
      <h2 id="facts-h">
        Field notes
        <span className="aside">From Wikipedia</span>
      </h2>
      {!data ? (
        <p className="empty is-loading">Finding today&apos;s notes…</p>
      ) : !facts ? (
        <p className="empty">{data.status !== "ok" ? data.message : ""}</p>
      ) : (
        <ul className="facts">
          {facts.map((f) => {
            const topic = FACT_TOPICS.find((t) => t.id === f.topic);
            const watched = starred[f.title] ?? f.watched;
            return (
              <li key={f.url} className="fact-item">
                <a className="fact" href={f.url} target="_blank" rel="noreferrer">
                  {f.image && (
                    // Wikimedia serves these already sized, so a plain img is enough.
                    <img className="fact-img" src={f.image} alt="" loading="lazy" decoding="async" />
                  )}
                  <span className="fact-body">
                    {topic && (
                      <span className="fact-topic">
                        <span aria-hidden>{topic.icon}</span> {topic.label}
                      </span>
                    )}
                    <span className="fact-title">{f.title}</span>
                    <span className="fact-text">{f.text}</span>
                  </span>
                </a>
                {watched !== undefined && (
                  <button
                    type="button"
                    className={watched ? "icon-btn fact-star is-on" : "icon-btn fact-star"}
                    aria-pressed={watched}
                    aria-label={watched ? `Remove ${f.title} from your Wikipedia watchlist` : `Save ${f.title} to your Wikipedia watchlist`}
                    title={watched ? "On your watchlist" : "Save to your watchlist"}
                    onClick={() => toggleWatch(f.title, !watched)}
                  >
                    <Star filled={watched} />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {starError && <p className="empty">{starError}</p>}
      {facts && (
        <button type="button" className="btn btn-quiet facts-more" onClick={() => setMore((n) => n + 1)}>
          Three more
        </button>
      )}
    </section>
  );
}
