import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import type { Db } from "./client";
import { encodeDatabaseUrl } from "./connection-url";
import * as schema from "./schema";

export interface PostgresHandle {
  db: Db;
  close: () => Promise<void>;
}

/**
 * A postgres-js client for Supabase. `prepare: false` works with Supabase's connection pooler in
 * both session mode (port 5432: local dev and scripts) and transaction mode (port 6543: serverless).
 */
export function postgresClient(url: string, max: number) {
  return postgres(encodeDatabaseUrl(url), { prepare: false, max, onnotice: () => {} });
}

/**
 * The Supabase database through Drizzle. It connects as the database owner, so the app's own
 * queries must go through `asUser` (row level security); scripts use it directly for migrations
 * and the system seed.
 */
export function openPostgres(
  url: string = requiredDatabaseUrl(),
  options: { max?: number } = {},
): PostgresHandle {
  const client = postgresClient(url, options.max ?? 5);
  return { db: drizzle({ client, schema }), close: () => client.end({ timeout: 5 }) };
}

/** The connection string from `.env` (see `.env.example`). */
export function requiredDatabaseUrl(): string {
  const url = process.env.SUPABASE_DB_URL;
  if (!url) throw new Error("SUPABASE_DB_URL is missing: add it to .env (see .env.example)");
  return url;
}
