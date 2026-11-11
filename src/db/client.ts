import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { getServerEnv } from "@/env";
import * as schema from "@/db/schema";

/**
 * Any Drizzle Postgres database. Neon in production and PGlite in tests both
 * satisfy it, so the limits code runs unchanged against either.
 */
export type Database = PgDatabase<PgQueryResultHKT, typeof schema>;

let cached: Database | undefined;

/** The Neon database. Throws a readable error if DATABASE_URL is not set. */
export function getDb(): Database {
  if (cached) return cached;
  const { DATABASE_URL } = getServerEnv();
  if (!DATABASE_URL) {
    throw new Error(
      "DATABASE_URL is not set. Add your Neon connection string from https://console.neon.tech to .env.local.",
    );
  }
  cached = drizzle(neon(DATABASE_URL), { schema });
  return cached;
}
