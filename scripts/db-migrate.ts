/**
 * Applies database migrations (src/db/migrations) to the local database.
 * Until M4 the local database is PGlite in .pglite/dev (gitignored); `rm -rf .pglite` resets it.
 */
import { LOCAL_DB_DIR, openPglite } from "@/db/pglite";

async function main() {
  const { close } = await openPglite(LOCAL_DB_DIR);
  await close();
  console.log(`✓ Baza je ažurna (sve migracije primenjene) — ${LOCAL_DB_DIR}`);
}

void main();
