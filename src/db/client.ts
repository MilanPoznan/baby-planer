import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import type * as schema from "./schema";

/**
 * Any Drizzle Postgres database (or transaction) with our schema: PGlite locally
 * and in tests, Postgres/Supabase from M4. Repository functions accept this type.
 */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;
