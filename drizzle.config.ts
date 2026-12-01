import { defineConfig } from "drizzle-kit";

// Migrations are generated from src/db/schema.ts (`pnpm db:generate`) and applied by
// scripts/db-migrate.ts, which works for the local PGlite database and (from M4) Postgres.
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./src/db/migrations",
  strict: true,
});
