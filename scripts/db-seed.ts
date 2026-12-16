/**
 * Writes the system catalog and recipes (data/seed) into the database.
 * Idempotent: running it again only writes what changed in the JSON files.
 *
 *   pnpm db:seed            local PGlite database in .pglite/dev
 *   pnpm db:seed --remote   Supabase database from SUPABASE_DB_URL in .env (run db:migrate first)
 */
import type { Db } from "@/db/client";
import { LOCAL_DB_DIR, openPglite } from "@/db/pglite";
import { openPostgres } from "@/db/postgres";
import { seedDatabase, type SeedCounts } from "@/db/seed";
import { loadSeed } from "@/seed/load";
import { explainConnectionError, isRemote, loadDotEnv } from "./remote";

const counts = (c: SeedCounts) =>
  `${c.inserted} novih, ${c.updated} izmenjenih, ${c.unchanged} bez promene`;

async function open(): Promise<{ db: Db; close: () => Promise<void>; where: string }> {
  if (!isRemote) return { ...(await openPglite(LOCAL_DB_DIR)), where: LOCAL_DB_DIR };
  loadDotEnv();
  return { ...openPostgres(undefined, { max: 1 }), where: "Supabase bazu" };
}

async function main() {
  const { db, close, where } = await open();
  try {
    const report = await seedDatabase(db, loadSeed());
    console.log(`✓ Seed upisan u ${where}`);
    console.log(`  Sastojci: ${counts(report.ingredients)}`);
    console.log(
      `  Recepti:  ${counts(report.recipes)}${report.recipes.archived ? `, ${report.recipes.archived} arhivirano` : ""}`,
    );
  } catch (error) {
    if (!isRemote) throw error;
    console.log(`✗ Seed nije upisan: ${explainConnectionError(error)}`);
    process.exitCode = 1;
  } finally {
    await close().catch(() => {});
  }
}

void main();
