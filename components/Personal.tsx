"use client";

import Link from "next/link";
import { useState, type FormEvent, type RefObject } from "react";
import { ENERGY, MOODS, SLEEP, shiftDay, streak, TOP_LIMIT, type Action, type AppState, type CheckIn as CheckInT, type Todo } from "@/lib/state";
import { Battery, Check, Close, Star } from "./Icons";
import { newId } from "./hooks";

type Dispatch = (a: Action) => void;

function CheckBtn({ checked, label, onClick }: { checked: boolean; label: string; onClick: () => void }) {
  return (
    <button type="button" role="checkbox" aria-checked={checked} aria-label={label} className="check" onClick={onClick}>
      <Check />
    </button>
  );
}

// ---------- Check-in ----------

export function CheckIn({ value, today, dispatch }: { value: CheckInT; today: string; dispatch: Dispatch }) {
  const moods = value.moods ?? [];
  const complete = Boolean(value.sleep && value.energy && moods.length);
  // Stays open while you're picking (moods take several taps); "Done" folds it.
  const [open, setOpen] = useState(false);
  const set = (key: "sleep" | "energy", v: number) => {
    setOpen(true);
    dispatch({ type: "checkin/set", day: today, key, value: value[key] === v ? null : v });
  };
  const toggleMood = (mood: string) => {
    setOpen(true);
    dispatch({ type: "checkin/mood", day: today, mood });
  };

  if (complete && !open) {
    const picked = MOODS.filter((m) => moods.includes(m.id));
    return (
      <section className="section s-checkin" aria-labelledby="checkin-h">
        <h2 id="checkin-h">How you&apos;re doing</h2>
        <p className="checkin-summary">
          Slept {SLEEP[value.sleep! - 1].toLowerCase()}, energy is {ENERGY[value.energy! - 1].toLowerCase()}, feeling{" "}
          {andList(picked.map((m) => m.label.toLowerCase()))} <span aria-hidden>{picked.map((m) => m.icon).join(" ")}</span>
          <button type="button" className="link-btn" onClick={() => setOpen(true)}>
            Change
          </button>
        </p>
      </section>
    );
  }

  return (
    <section className="section s-checkin" aria-labelledby="checkin-h">
      <h2 id="checkin-h">
        How are you today?
        <span className="aside">Pick all that fit</span>
      </h2>
      <div className="checkin">
        <Row label="Sleep" id="ci-sleep" className="choices choices-4">
          {SLEEP.map((label, i) => (
            <Choice key={label} pressed={value.sleep === i + 1} onClick={() => set("sleep", i + 1)} label={`Slept ${label}`}>
              <span className="choice-text">{label}</span>
            </Choice>
          ))}
        </Row>
        <Row label="Energy" id="ci-energy" className="choices">
          {ENERGY.map((label, i) => (
            <Choice key={label} pressed={value.energy === i + 1} onClick={() => set("energy", i + 1)} label={`Energy ${label}`}>
              <Battery level={i + 1} />
              <span className="choice-sub">{label}</span>
            </Choice>
          ))}
        </Row>
        <Row label="Mood" id="ci-mood" className="moods">
          {MOODS.map((m) => (
            <button
              key={m.id}
              type="button"
              className={`mood tone-${m.tone}`}
              aria-pressed={moods.includes(m.id)}
              onClick={() => toggleMood(m.id)}
            >
              <span aria-hidden>{m.icon}</span>
              {m.label}
            </button>
          ))}
        </Row>
      </div>
      {complete && (
        <button type="button" className="btn btn-quiet" onClick={() => setOpen(false)}>
          Done
        </button>
      )}
    </section>
  );
}

/** "a", "a and b", "a, b and c" */
function andList(items: string[]) {
  return items.length < 2 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}

function Row({ label, id, className, children }: { label: string; id: string; className: string; children: React.ReactNode }) {
  return (
    <div className="checkin-row">
      <span className="checkin-label" id={id}>
        {label}
      </span>
      <div className={className} role="group" aria-labelledby={id}>
        {children}
      </div>
    </div>
  );
}

function Choice({ pressed, onClick, label, children }: { pressed: boolean; onClick: () => void; label: string; children: React.ReactNode }) {
  return (
    <button type="button" className="choice" aria-pressed={pressed} aria-label={label} onClick={onClick}>
      {children}
    </button>
  );
}

// ---------- Top 3 ----------

export function TopThree({
  items,
  leftovers,
  today,
  dispatch,
}: {
  items: Todo[];
  leftovers: Todo[];
  today: string;
  dispatch: Dispatch;
}) {
  const [draft, setDraft] = useState("");
  const done = items.filter((t) => t.done).length;
  const allDone = items.length === TOP_LIMIT && done === TOP_LIMIT;
  const empties = TOP_LIMIT - items.length;

  const add = (e: FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    dispatch({ type: "todo/add", id: newId(), text, at: new Date().toISOString(), focus: today });
    setDraft("");
  };

  return (
    <section className="section s-top" aria-labelledby="top-h">
      <h2 id="top-h">
        Today&apos;s top 3
        {items.length > 0 && <span className="aside">{allDone ? "All three done" : `${done} of ${items.length} done`}</span>}
      </h2>

      <ul className="slots">
        {items.map((t) => (
          <li key={t.id} className={t.done ? "slot is-done" : "slot"}>
            <CheckBtn
              checked={t.done}
              label={t.done ? `Mark "${t.text}" as not done` : `Mark "${t.text}" as done`}
              onClick={() => dispatch({ type: "todo/toggle", id: t.id, at: new Date().toISOString(), day: today })}
            />
            <span className="slot-text">
              <span className="mark">{t.text}</span>
            </span>
            {!t.done && (
              <button
                type="button"
                className="icon-btn"
                aria-label={`Move "${t.text}" back to the brain dump`}
                title="Move back to the brain dump"
                onClick={() => dispatch({ type: "todo/focus", id: t.id, day: null })}
              >
                <Close />
              </button>
            )}
          </li>
        ))}
        {empties > 0 && (
          <li className="slot is-empty">
            <form onSubmit={add} className="slot-form">
              <input
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={items.length === 0 ? "What would make today feel done?" : "Add another, or star one below"}
                aria-label="Add a top-3 item"
                maxLength={300}
                enterKeyHint="done"
              />
            </form>
          </li>
        )}
        {Array.from({ length: Math.max(0, empties - 1) }, (_, i) => (
          <li key={i} className="slot is-placeholder" aria-hidden />
        ))}
      </ul>

      {allDone && <p className="win">That&apos;s the day&apos;s win. Anything else is a bonus.</p>}

      {leftovers.length > 0 && empties > 0 && (
        <div className="carry">
          <span>
            {leftovers.length === 1
              ? `"${leftovers[0].text}" didn't get finished earlier.`
              : `${leftovers.length} top items didn't get finished earlier.`}
          </span>
          <button
            type="button"
            className="btn btn-quiet"
            onClick={() => dispatch({ type: "todo/carry", ids: leftovers.map((t) => t.id), day: today })}
          >
            Bring {leftovers.length === 1 ? "it" : "them"} into today
          </button>
        </div>
      )}
    </section>
  );
}

// ---------- Brain dump ----------

export function Todos({
  open,
  doneToday,
  today,
  topFull,
  dispatch,
  inputRef,
}: {
  open: Todo[];
  doneToday: Todo[];
  today: string;
  topFull: boolean;
  dispatch: Dispatch;
  inputRef: RefObject<HTMLInputElement | null>;
}) {
  const [draft, setDraft] = useState("");

  const add = (e: FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    dispatch({ type: "todo/add", id: newId(), text, at: new Date().toISOString() });
    setDraft("");
  };

  const toggle = (t: Todo) => dispatch({ type: "todo/toggle", id: t.id, at: new Date().toISOString(), day: today });

  return (
    <section className="section s-todos optional" aria-labelledby="dump-h">
      <h2 id="dump-h">
        Brain dump
        {open.length > 0 && <span className="aside">{open.length} open</span>}
      </h2>
      <form className="dump" onSubmit={add}>
        <input
          ref={inputRef}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Get it out of your head…"
          aria-label="Add a to-do"
          aria-keyshortcuts="n"
          maxLength={300}
          enterKeyHint="done"
        />
        <button type="submit" className="btn btn-accent">
          Add
        </button>
      </form>

      {open.length === 0 && doneToday.length === 0 && (
        <p className="empty">Empty head, empty list. Anything that pops up goes here so you can stop holding it.</p>
      )}

      <ul className="todos">
        {open.map((t) => (
          <li key={t.id} className="todo">
            <CheckBtn checked={false} label={`Mark "${t.text}" as done`} onClick={() => toggle(t)} />
            <span className="todo-text">{t.text}</span>
            <button
              type="button"
              className="icon-btn star"
              aria-label={topFull ? "Top 3 is full" : `Add "${t.text}" to today's top 3`}
              title={topFull ? "Top 3 is full" : "Add to today's top 3"}
              disabled={topFull}
              onClick={() => dispatch({ type: "todo/focus", id: t.id, day: today })}
            >
              <Star />
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label={`Delete "${t.text}"`}
              title="Delete"
              onClick={() => dispatch({ type: "todo/delete", id: t.id })}
            >
              <Close />
            </button>
          </li>
        ))}
      </ul>

      {doneToday.length > 0 && (
        <details className="done-today">
          <summary>Done today ({doneToday.length})</summary>
          <ul className="todos">
            {doneToday.map((t) => (
              <li key={t.id} className="todo is-done">
                <CheckBtn checked label={`Mark "${t.text}" as not done`} onClick={() => toggle(t)} />
                <span className="todo-text">
                  <span className="mark">{t.text}</span>
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

// ---------- Habits ----------

export function Habits({ state, today, dispatch }: { state: AppState; today: string; dispatch: Dispatch }) {
  const doneToday = state.habitLog[today] ?? [];
  const week = Array.from({ length: 7 }, (_, i) => shiftDay(today, i - 6));

  return (
    <section className="section s-habits optional" aria-labelledby="habits-h">
      <h2 id="habits-h">
        Habits
        {state.habits.length > 0 && (
          <span className="aside">
            {state.habits.filter((h) => doneToday.includes(h.id)).length} of {state.habits.length} today
          </span>
        )}
      </h2>
      {state.habits.length === 0 ? (
        <p className="empty">
          No habits yet. <Link href="/settings#habits">Add one in Settings</Link>
        </p>
      ) : (
        <ul className="habits">
          {state.habits.map((h) => {
            const on = doneToday.includes(h.id);
            const n = streak(state, h.id, today);
            return (
              <li key={h.id}>
                <button
                  type="button"
                  className={on ? "habit is-on" : "habit"}
                  aria-pressed={on}
                  aria-label={`${h.name}. ${on ? "Done today" : "Not done yet"}. ${n} day streak.`}
                  onClick={() => dispatch({ type: "habit/toggle", id: h.id, day: today })}
                >
                  <span className="habit-emoji" aria-hidden>
                    {h.emoji}
                  </span>
                  <span className="habit-body">
                    <span className="habit-name">{h.name}</span>
                    <span className="dots" aria-hidden>
                      {week.map((d) => (
                        <span
                          key={d}
                          className={[
                            "dot",
                            (state.habitLog[d] ?? []).includes(h.id) && "is-on",
                            d === today && "is-today",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                        />
                      ))}
                    </span>
                  </span>
                  <span className="habit-streak">{n > 0 ? `${n} ${n === 1 ? "day" : "days"}` : ""}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
