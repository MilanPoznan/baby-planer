/**
 * Writes the system catalog and recipes (data/seed) into the local database.
 * Idempotent: running it again only writes what changed in the JSON files.
 */
import { LOCAL_DB_DIR, openPglite } from "@/db/pglite";
import { seedDatabase, type SeedCounts } from "@/db/seed";
import { loadSeed } from "@/seed/load";

const counts = (c: SeedCounts) =>
  `${c.inserted} novih, ${c.updated} izmenjenih, ${c.unchanged} bez promene`;

async function main() {
  const { db, close } = await openPglite(LOCAL_DB_DIR);
  try {
    const report = await seedDatabase(db, loadSeed());
    console.log(`✓ Seed upisan u ${LOCAL_DB_DIR}`);
    console.log(`  Sastojci: ${counts(report.ingredients)}`);
    console.log(
      `  Recepti:  ${counts(report.recipes)}${report.recipes.archived ? `, ${report.recipes.archived} arhivirano` : ""}`,
    );
  } finally {
    await close();
  }
}

void main();
