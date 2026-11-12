// Applies pending migrations to the database in DATABASE_URL.
import { createDb } from "./client";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set. The embedded development database migrates itself on start.");
  process.exit(1);
}

const handle = createDb({ url });
try {
  await handle.migrate();
  console.log("Migrations applied.");
} finally {
  await handle.close();
}
