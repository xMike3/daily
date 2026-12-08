import { promises as fs } from "node:fs";
import path from "node:path";
import { Redis } from "@upstash/redis";
import postgres from "postgres";
import { normalizeState, type AppState } from "./state";

// Where the to-dos, habits and check-ins live:
//  - Postgres (Supabase, Neon, …) when DATABASE_URL or POSTGRES_URL is set
//  - Upstash Redis when its env vars are set
//  - a JSON file in .data/ when running locally
//  - memory as a last resort (Vercel without storage; resets on cold start)

const KEY = "daily:state:v1";
const FILE = path.join(process.cwd(), ".data", "state.json");

export type StorageKind = "postgres" | "redis" | "file" | "memory";

let pg: postgres.Sql | null | undefined;
export function db(): postgres.Sql | null {
  if (pg !== undefined) return pg;
  const raw = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!raw) return (pg = null);
  const url = new URL(raw);
  // Hosted URLs carry extra hints (Supabase adds `supa=`, for one) that the
  // server would reject as settings. TLS is set below instead.
  for (const k of [...url.searchParams.keys()]) url.searchParams.delete(k);
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  pg = postgres(url.toString(), {
    ssl: local ? false : "require",
    max: 1, // one connection per serverless instance
    idle_timeout: 20,
    connect_timeout: 10,
    prepare: false, // transaction poolers (Supabase's included) don't keep prepared statements
    onnotice: () => {}, // "already exists, skipping" on every cold start is noise
  });
  return pg;
}

let tableReady: Promise<void> | null = null;
export function ensureTables(sql: postgres.Sql): Promise<void> {
  // Its own schema, which Supabase doesn't expose through its public API,
  // plus row-level security with no policies as a second lock. Only this
  // server's direct connection can read it.
  tableReady ??= (async () => {
    // "if not exists" still needs the right to create schemas, which a
    // login made just for Daily (one that owns a schema made for it) lacks.
    const [{ found }] = await sql`select exists (select 1 from pg_namespace where nspname = 'daily') as found`;
    if (!found) await sql`create schema daily`;
    await sql`
      create table if not exists daily.state (
        key text primary key,
        data jsonb not null,
        updated_at timestamptz not null default now()
      )`;
    await sql`alter table daily.state enable row level security`;
    await sql`
      create table if not exists daily.journal (
        day text primary key,
        body text not null,
        updated_at timestamptz not null default now()
      )`;
    await sql`alter table daily.journal enable row level security`;
  })().catch((err) => {
    tableReady = null;
    throw err;
  });
  return tableReady;
}

let client: Redis | null | undefined;
export function redis(): Redis | null {
  if (client !== undefined) return client;
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  client = url && token ? new Redis({ url, token }) : null;
  return client;
}

export function storageKind(): StorageKind {
  if (db()) return "postgres";
  if (redis()) return "redis";
  return process.env.VERCEL ? "memory" : "file";
}

const g = globalThis as unknown as { __dailyState?: AppState };

export async function loadState(): Promise<AppState> {
  const kind = storageKind();
  if (kind === "postgres") {
    const sql = db()!;
    await ensureTables(sql);
    const rows = await sql`select data from daily.state where key = ${KEY}`;
    return normalizeState(rows[0]?.data ?? null);
  }
  if (kind === "redis") return normalizeState(await redis()!.get(KEY));
  if (kind === "file") {
    try {
      return normalizeState(JSON.parse(await fs.readFile(FILE, "utf8")));
    } catch {
      return normalizeState(null);
    }
  }
  return (g.__dailyState ??= normalizeState(null));
}

let queue: Promise<unknown> = Promise.resolve();

/**
 * Read-modify-write, one at a time per server instance. With Postgres the
 * row is also locked, so two instances can't overwrite each other.
 */
export function updateState(fn: (s: AppState) => AppState | null): Promise<AppState | null> {
  const run = queue.then(async () => {
    if (storageKind() === "postgres") return updateRow(fn);
    const next = fn(await loadState());
    if (next) await saveState(next);
    return next;
  });
  queue = run.catch(() => undefined);
  return run;
}

async function updateRow(fn: (s: AppState) => AppState | null): Promise<AppState | null> {
  const sql = db()!;
  await ensureTables(sql);
  return sql.begin(async (tx) => {
    await tx`insert into daily.state (key, data) values (${KEY}, '{}'::jsonb) on conflict (key) do nothing`;
    const rows = await tx`select data from daily.state where key = ${KEY} for update`;
    const next = fn(normalizeState(rows[0]?.data ?? null));
    if (next) {
      await tx`update daily.state set data = ${tx.json(next)}, updated_at = now() where key = ${KEY}`;
    }
    return next;
  });
}

async function saveState(state: AppState): Promise<void> {
  const kind = storageKind();
  if (kind === "redis") {
    await redis()!.set(KEY, state);
  } else if (kind === "file") {
    await fs.mkdir(path.dirname(FILE), { recursive: true });
    await fs.writeFile(FILE, JSON.stringify(state, null, 2));
  } else {
    g.__dailyState = state;
  }
}

// Small server-only documents (sign-in tokens and the like) that must never
// ride along with the state sent to the browser. Same storage, own key.

const docMemory = globalThis as unknown as { __dailyDocs?: Record<string, unknown> };
const docFile = (key: string) => path.join(process.cwd(), ".data", `${key.replace(/[^\w-]+/g, "_")}.json`);

export async function loadDoc<T>(key: string): Promise<T | null> {
  const kind = storageKind();
  if (kind === "postgres") {
    const sql = db()!;
    await ensureTables(sql);
    const rows = await sql`select data from daily.state where key = ${key}`;
    return (rows[0]?.data as T | undefined) ?? null;
  }
  if (kind === "redis") return (await redis()!.get<T>(key)) ?? null;
  if (kind === "file") {
    try {
      return JSON.parse(await fs.readFile(docFile(key), "utf8")) as T;
    } catch {
      return null;
    }
  }
  return ((docMemory.__dailyDocs ??= {})[key] as T | undefined) ?? null;
}

export async function saveDoc(key: string, value: unknown): Promise<void> {
  const kind = storageKind();
  if (kind === "postgres") {
    const sql = db()!;
    await ensureTables(sql);
    await sql`
      insert into daily.state (key, data, updated_at) values (${key}, ${sql.json(value as never)}, now())
      on conflict (key) do update set data = excluded.data, updated_at = now()`;
  } else if (kind === "redis") {
    await redis()!.set(key, value);
  } else if (kind === "file") {
    await fs.mkdir(path.dirname(docFile(key)), { recursive: true });
    await fs.writeFile(docFile(key), JSON.stringify(value, null, 2));
  } else {
    (docMemory.__dailyDocs ??= {})[key] = value;
  }
}
