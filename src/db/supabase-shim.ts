import { sql, type SQL } from "drizzle-orm";

/**
 * The parts of Supabase our migrations and row level security rely on, for the local PGlite
 * database and tests only (never run against Supabase, where they already exist):
 * the `auth.users` table, `auth.uid()` (the signed-in user from the request's JWT claims) and the
 * API roles. Default privileges copy Supabase's, so `anon` gets table rights here too and the
 * tests prove that row level security, not missing grants, keeps it out.
 */
export const SUPABASE_SHIM_SQL = `
CREATE SCHEMA IF NOT EXISTS auth;
CREATE TABLE IF NOT EXISTS auth.users (id uuid PRIMARY KEY, email varchar(255));
CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'
  )::uuid
$$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN
    CREATE ROLE anon NOLOGIN NOINHERIT;
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'authenticated') THEN
    CREATE ROLE authenticated NOLOGIN NOINHERIT;
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'service_role') THEN
    CREATE ROLE service_role NOLOGIN NOINHERIT BYPASSRLS;
  END IF;
END $$;
GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated, service_role;
`;

/** A user in the local `auth.users` (PGlite only; on Supabase, accounts come from sign-in). */
export async function insertLocalUser(
  db: { execute: (query: SQL) => Promise<unknown> },
  user: { id: string; email: string },
): Promise<void> {
  await db.execute(
    sql`INSERT INTO auth.users (id, email) VALUES (${user.id}, ${user.email}) ON CONFLICT (id) DO NOTHING`,
  );
}
