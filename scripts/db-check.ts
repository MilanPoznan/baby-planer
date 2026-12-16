/**
 * Checks the connection to the Supabase database (SUPABASE_DB_URL in .env) without printing any
 * part of the connection string.
 *
 *   pnpm db:check
 */
import { sql } from "drizzle-orm";
import { openPostgres } from "@/db/postgres";
import { explainConnectionError, loadDotEnv } from "./remote";

async function main() {
  loadDotEnv();
  if (!process.env.SUPABASE_DB_URL) {
    console.log("✗ U .env nema SUPABASE_DB_URL (vidi .env.example)");
    process.exitCode = 1;
    return;
  }
  const { db, close } = openPostgres(undefined, { max: 1 });
  try {
    const result = (await db.execute(
      sql`SELECT split_part(version(), ' ', 2) AS version`,
    )) as unknown as { version: string }[];
    console.log(`✓ Veza sa Supabase bazom radi (Postgres ${result[0]?.version})`);
  } catch (error) {
    console.log(`✗ Veza ne radi: ${explainConnectionError(error)}`);
    process.exitCode = 1;
  } finally {
    await close().catch(() => {});
  }
}

void main();
