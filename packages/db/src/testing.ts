import { createDb, type DbHandle } from "./client";

/** A fresh, fully migrated in-memory database for tests. */
export async function createTestDb(): Promise<DbHandle> {
  const handle = createDb();
  await handle.migrate();
  return handle;
}
