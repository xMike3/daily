import { promises as fs } from "node:fs";
import path from "node:path";
import { db, ensureTables, redis, storageKind } from "./store";
import type { JournalEntry } from "./types";

// Journal entries, one per day, kept apart from the main state so a year of
// writing doesn't ride along with every tap on a to-do. Same storage as the
// rest: Postgres table, Redis hash, local file, or memory.

export const JOURNAL_MAX = 20_000;
const HASH = "daily:journal:v1";
const FILE = path.join(process.cwd(), ".data", "journal.json");

const g = globalThis as unknown as { __dailyJournal?: Record<string, JournalEntry> };

export async function getEntry(day: string): Promise<JournalEntry | null> {
  const kind = storageKind();
  if (kind === "postgres") {
    const sql = db()!;
    await ensureTables(sql);
    const rows = await sql`select day, body, updated_at from daily.journal where day = ${day}`;
    return rows[0] ? fromRow(rows[0]) : null;
  }
  if (kind === "redis") return (await redis()!.hget<JournalEntry>(HASH, day)) ?? null;
  return (await readAll())[day] ?? null;
}

/** Newest first. `before` pages back through older days. */
export async function listEntries(limit: number, before?: string): Promise<JournalEntry[]> {
  const kind = storageKind();
  if (kind === "postgres") {
    const sql = db()!;
    await ensureTables(sql);
    const rows = before
      ? await sql`select day, body, updated_at from daily.journal where day < ${before} order by day desc limit ${limit}`
      : await sql`select day, body, updated_at from daily.journal order by day desc limit ${limit}`;
    return rows.map(fromRow);
  }
  const all =
    kind === "redis" ? Object.values((await redis()!.hgetall<Record<string, JournalEntry>>(HASH)) ?? {}) : Object.values(await readAll());
  return all
    .filter((e) => !before || e.day < before)
    .sort((a, b) => (a.day < b.day ? 1 : -1))
    .slice(0, limit);
}

/** Saves the day's entry; blank text removes it. */
export async function saveEntry(day: string, text: string): Promise<JournalEntry | null> {
  const body = text.replace(/\s+$/, "");
  const kind = storageKind();
  const entry: JournalEntry = { day, text: body, updatedAt: new Date().toISOString() };

  if (kind === "postgres") {
    const sql = db()!;
    await ensureTables(sql);
    if (!body.trim()) {
      await sql`delete from daily.journal where day = ${day}`;
      return null;
    }
    const rows = await sql`
      insert into daily.journal (day, body, updated_at) values (${day}, ${body}, now())
      on conflict (day) do update set body = excluded.body, updated_at = now()
      returning day, body, updated_at`;
    return fromRow(rows[0]);
  }
  if (kind === "redis") {
    if (!body.trim()) await redis()!.hdel(HASH, day);
    else await redis()!.hset(HASH, { [day]: entry });
    return body.trim() ? entry : null;
  }

  const all = await readAll();
  if (body.trim()) all[day] = entry;
  else delete all[day];
  if (kind === "file") {
    await fs.mkdir(path.dirname(FILE), { recursive: true });
    await fs.writeFile(FILE, JSON.stringify(all, null, 2));
  } else {
    g.__dailyJournal = all;
  }
  return body.trim() ? entry : null;
}

async function readAll(): Promise<Record<string, JournalEntry>> {
  if (storageKind() === "memory") return (g.__dailyJournal ??= {});
  try {
    return JSON.parse(await fs.readFile(FILE, "utf8")) as Record<string, JournalEntry>;
  } catch {
    return {};
  }
}

function fromRow(r: Record<string, unknown>): JournalEntry {
  const at = r.updated_at;
  return { day: String(r.day), text: String(r.body), updatedAt: at instanceof Date ? at.toISOString() : String(at) };
}
