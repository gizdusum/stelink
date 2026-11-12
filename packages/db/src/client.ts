import { existsSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { migrate as migratePg } from "drizzle-orm/node-postgres/migrator";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { migrate as migratePglite } from "drizzle-orm/pglite/migrator";
import pg from "pg";
import * as schema from "./schema";

/** Driver-independent database handle used by all domain code. */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

export type DbHandle = {
  db: Db;
  kind: "postgres" | "pglite";
  /** Applies pending migrations. Safe to call more than once. */
  migrate: () => Promise<void>;
  close: () => Promise<void>;
};

export type CreateDbOptions = {
  /** Postgres connection string. When empty, an embedded PGlite database is used. */
  url?: string;
  /** Directory for the embedded database. Omit for an in-memory database. */
  dataDir?: string;
  migrationsFolder?: string;
};

/** Finds the SQL migrations whether the process runs from the repo root or from apps/web. */
export function resolveMigrationsFolder(explicit?: string): string {
  const candidates = [
    explicit,
    process.env.STELINK_MIGRATIONS_DIR,
    path.join(process.cwd(), "packages/db/drizzle"),
    path.join(process.cwd(), "../../packages/db/drizzle"),
    path.join(process.cwd(), "drizzle"),
  ].filter((value): value is string => Boolean(value));
  for (const candidate of candidates) {
    if (existsSync(path.join(candidate, "meta/_journal.json"))) return candidate;
  }
  throw new Error(`Could not find database migrations. Looked in: ${candidates.join(", ")}`);
}

export function createDb(options: CreateDbOptions = {}): DbHandle {
  if (options.url) {
    const pool = new pg.Pool({ connectionString: options.url, max: 10 });
    const db = drizzlePg(pool, { schema });
    return {
      db: db as unknown as Db,
      kind: "postgres",
      migrate: () => migratePg(db, { migrationsFolder: resolveMigrationsFolder(options.migrationsFolder) }),
      close: () => pool.end(),
    };
  }

  const client = new PGlite(options.dataDir);
  const db = drizzlePglite(client, { schema });
  return {
    db: db as unknown as Db,
    kind: "pglite",
    migrate: () => migratePglite(db, { migrationsFolder: resolveMigrationsFolder(options.migrationsFolder) }),
    close: () => client.close(),
  };
}
