import { asUser } from "@/db/as-user";
import type { Db } from "@/db/client";
import { openPostgres, type PostgresHandle } from "@/db/postgres";
import type { CurrentUser } from "./auth";

// One connection pool per server process (kept across hot reloads in development).
const globalForDb = globalThis as unknown as { bebaPlanerDb?: PostgresHandle };

function appDb(): Db {
  globalForDb.bebaPlanerDb ??= openPostgres();
  return globalForDb.bebaPlanerDb.db;
}

/**
 * Database work for the signed-in user. Runs under row level security as that user (`asUser`),
 * so app code only ever sees the user's own household. The only way app code reaches the database.
 */
export function withUser<T>(user: CurrentUser, fn: (tx: Db) => Promise<T>): Promise<T> {
  return asUser(appDb(), user.id, fn);
}
