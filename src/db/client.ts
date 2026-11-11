import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import path from "node:path";
import { getServerEnv, isRealDeployment } from "@/env";
import * as schema from "@/db/schema";

/**
 * Any Drizzle Postgres database. Neon in production and PGlite in tests and
 * local development both satisfy it, so the same code runs against either.
 */
export type Database = PgDatabase<PgQueryResultHKT, typeof schema>;

declare global {
  var __promptforgeDb: Promise<Database> | undefined;
}

/**
 * A temporary in-process Postgres (PGlite) with the real migrations applied.
 * Used only when DATABASE_URL is empty and this is not a real deployment, so
 * mock mode, local development and CI work with no database account. Data is
 * lost when the server stops.
 */
async function createLocalDatabase(): Promise<Database> {
  const [{ PGlite }, { drizzle: drizzleLocal }, { migrate }] =
    await Promise.all([
      import("@electric-sql/pglite"),
      import("drizzle-orm/pglite"),
      import("drizzle-orm/pglite/migrator"),
    ]);
  const client = new PGlite();
  const db = drizzleLocal(client, { schema });
  await migrate(db, { migrationsFolder: path.join(process.cwd(), "drizzle") });
  console.info(
    "DATABASE_URL is not set: using a temporary in-memory database (development only).",
  );
  return db as unknown as Database;
}

async function createDatabase(): Promise<Database> {
  const env = getServerEnv();
  if (env.DATABASE_URL) return drizzle(neon(env.DATABASE_URL), { schema });

  if (isRealDeployment(env)) {
    throw new Error(
      "DATABASE_URL is not set. Add your Neon connection string from https://console.neon.tech.",
    );
  }
  return createLocalDatabase();
}

/**
 * The database: Neon when DATABASE_URL is set, otherwise a temporary local one
 * outside real deployments. One instance per server process.
 */
export function getDb(): Promise<Database> {
  if (!globalThis.__promptforgeDb) {
    const pending = createDatabase();
    globalThis.__promptforgeDb = pending;
    // Do not cache a failure: let the next call try again.
    pending.catch(() => {
      if (globalThis.__promptforgeDb === pending) {
        globalThis.__promptforgeDb = undefined;
      }
    });
  }
  return globalThis.__promptforgeDb;
}

/** Drop the cached database. Tests use this between suites. */
export function resetDbForTests(): void {
  globalThis.__promptforgeDb = undefined;
}
