import { mkdirSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import type { Db } from "./client";
import * as schema from "./schema";
import { SUPABASE_SHIM_SQL } from "./supabase-shim";

/** Resolved from the project root (pnpm scripts and Vitest run there; scripts are CommonJS). */
export const MIGRATIONS_FOLDER = path.resolve("src/db/migrations");

/** Local development database (gitignored), used by `pnpm db:*` without `--remote`. */
export const LOCAL_DB_DIR = ".pglite/dev";

export interface PgliteHandle {
  db: Db;
  close: () => Promise<void>;
}

/**
 * Opens PGlite (in-memory without `dataDir`) and applies all migrations.
 * Postgres compiled to WebAssembly: real SQL, constraints, views and row level security, no server.
 * The Supabase shim (auth schema, roles) goes in first, so the same migrations run here and there.
 */
export async function openPglite(dataDir?: string): Promise<PgliteHandle> {
  if (dataDir) mkdirSync(path.dirname(dataDir), { recursive: true });
  const client = new PGlite(dataDir);
  await client.exec(SUPABASE_SHIM_SQL);
  const db = drizzle({ client, schema });
  await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
  return { db, close: () => client.close() };
}
