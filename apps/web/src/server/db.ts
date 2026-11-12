import "server-only";
import path from "node:path";
import { createDb, type Db, type DbHandle } from "@stelink/db";
import { ensureDemoData } from "./domain/demo";
import { dataDir, databaseUrl } from "./env";

type State = { handle: DbHandle; ready: Promise<void> };

// Keep one connection across hot reloads in development.
const globalState = globalThis as typeof globalThis & { __stelinkDb?: State };

function init(): State {
  if (globalState.__stelinkDb) return globalState.__stelinkDb;
  const url = databaseUrl();
  const handle = url ? createDb({ url }) : createDb({ dataDir: path.join(dataDir(), "pglite") });
  // The embedded database migrates itself. A real Postgres is migrated
  // explicitly with `pnpm db:migrate` so deploys stay deliberate.
  const migrated = handle.kind === "pglite" ? handle.migrate() : Promise.resolve();
  const ready = migrated.then(() => ensureDemoData(handle.db));
  const state = { handle, ready };
  globalState.__stelinkDb = state;
  return state;
}

export async function getDb(): Promise<Db> {
  const state = init();
  await state.ready;
  return state.handle.db;
}
