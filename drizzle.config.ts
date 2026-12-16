import { defineConfig } from "drizzle-kit";

// Migrations are generated from src/db/schema.ts (`pnpm db:generate`) and applied by
// scripts/db-migrate.ts, for the local PGlite database or Supabase (`--remote`).
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./src/db/migrations",
  strict: true,
  // Supabase roles (anon, authenticated, …) and the auth schema already exist; never create them.
  entities: { roles: { provider: "supabase" } },
});
