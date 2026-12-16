import { sql } from "drizzle-orm";
import type { Db } from "./client";

/**
 * Runs `fn` in a transaction as the signed-in user: role `authenticated` and JWT claims with
 * `sub = userId`, exactly what Supabase sets for a request. Row level security (migration
 * `0004_rls.sql`) then decides every row, so a bug in app code can't show another household's data.
 * `SET LOCAL` ends with the transaction; the connection goes back to its own role afterwards.
 *
 * `userId` must come from a verified session (Supabase `auth.getUser()`), never from the client.
 */
export async function asUser<T>(db: Db, userId: string, fn: (tx: Db) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    const claims = JSON.stringify({ sub: userId, role: "authenticated" });
    await tx.execute(sql`SELECT set_config('request.jwt.claims', ${claims}, true)`);
    await tx.execute(sql`SET LOCAL ROLE authenticated`);
    return fn(tx);
  });
}

/** Runs `fn` as a visitor who is not signed in (role `anon`): sees no household data at all. */
export async function asAnonymous<T>(db: Db, fn: (tx: Db) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SET LOCAL ROLE anon`);
    return fn(tx);
  });
}
