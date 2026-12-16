/**
 * Shared by the db scripts: `--remote` means the Supabase database from SUPABASE_DB_URL in .env,
 * otherwise the local PGlite database in .pglite/dev.
 */
import { existsSync } from "node:fs";
import { CONNECTION_ERRORS } from "@/db/connection-url";

export const isRemote = process.argv.includes("--remote");

/** Next.js reads .env by itself; scripts load it here (Node's built-in loader, no dependency). */
export function loadDotEnv(): void {
  if (existsSync(".env")) process.loadEnvFile(".env");
}

/**
 * A database error in plain Serbian. Only the error code is used: the message of a failed
 * connection can echo part of the connection string, including the password.
 */
export function explainConnectionError(error: unknown): string {
  const code = String(
    (error as { code?: unknown; cause?: { code?: unknown } })?.code ??
      (error as { cause?: { code?: unknown } })?.cause?.code ??
      "",
  );
  return CONNECTION_ERRORS[code] ?? `greška ${code || "bez koda"}`;
}
