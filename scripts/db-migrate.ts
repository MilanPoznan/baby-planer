/**
 * Applies database migrations (src/db/migrations).
 *
 *   pnpm db:migrate            local PGlite database in .pglite/dev (`rm -rf .pglite` resets it)
 *   pnpm db:migrate --remote   Supabase database from SUPABASE_DB_URL in .env
 */
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { LOCAL_DB_DIR, MIGRATIONS_FOLDER, openPglite } from "@/db/pglite";
import { postgresClient, requiredDatabaseUrl } from "@/db/postgres";
import { explainConnectionError, isRemote, loadDotEnv } from "./remote";

async function migrateRemote() {
  loadDotEnv();
  const client = postgresClient(requiredDatabaseUrl(), 1);
  try {
    await migrate(drizzle({ client }), { migrationsFolder: MIGRATIONS_FOLDER });
    console.log("✓ Supabase baza je ažurna (sve migracije primenjene)");
  } catch (error) {
    console.log(`✗ Migracije nisu primenjene: ${explainConnectionError(error)}`);
    process.exitCode = 1;
  } finally {
    await client.end({ timeout: 5 }).catch(() => {});
  }
}

async function migrateLocal() {
  const { close } = await openPglite(LOCAL_DB_DIR);
  await close();
  console.log(`✓ Baza je ažurna (sve migracije primenjene) — ${LOCAL_DB_DIR}`);
}

void (isRemote ? migrateRemote() : migrateLocal());
