import "server-only";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const isProduction = process.env.NODE_ENV === "production";

/** Local data directory for the embedded development database and dev-only secrets. */
export function dataDir(): string {
  const dir = process.env.STELINK_DATA_DIR || path.join(process.cwd(), ".data");
  mkdirSync(dir, { recursive: true });
  return dir;
}

export function databaseUrl(): string | undefined {
  return process.env.DATABASE_URL || undefined;
}

/**
 * Session signing secret. Production must provide BETTER_AUTH_SECRET. In
 * development a random secret is generated once and kept in the git-ignored
 * data directory so sessions survive restarts.
 */
export function authSecret(): string {
  const fromEnv = process.env.BETTER_AUTH_SECRET;
  if (fromEnv && fromEnv.length >= 32) return fromEnv;
  if (isProduction && !process.env.STELINK_ALLOW_GENERATED_SECRET) {
    throw new Error("BETTER_AUTH_SECRET must be set to at least 32 characters in production.");
  }
  const file = path.join(dataDir(), "dev-auth-secret");
  if (existsSync(file)) return readFileSync(file, "utf8").trim();
  const secret = randomBytes(32).toString("base64url");
  writeFileSync(file, secret, { mode: 0o600 });
  return secret;
}

export function baseUrl(): string | undefined {
  return process.env.BETTER_AUTH_URL || undefined;
}
