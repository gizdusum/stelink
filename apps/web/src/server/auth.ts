import "server-only";
import { schema, type Db } from "@stelink/db";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { anonymous } from "better-auth/plugins";
import { getDb } from "./db";
import { authSecret, baseUrl } from "./env";

function createAuth(db: Db) {
  return betterAuth({
    secret: authSecret(),
    baseURL: baseUrl(),
    database: drizzleAdapter(db, { provider: "pg", schema }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 10,
      maxPasswordLength: 128,
      autoSignIn: true,
    },
    // Must stay last: lets server actions set the session cookie.
    plugins: [anonymous({ emailDomainName: "guest.stelink.invalid" }), nextCookies()],
  });
}

export type Auth = ReturnType<typeof createAuth>;

const globalState = globalThis as typeof globalThis & { __stelinkAuth?: Promise<Auth> };

/** The auth instance is created lazily so importing this module never opens the database. */
export function getAuth(): Promise<Auth> {
  globalState.__stelinkAuth ??= getDb().then(createAuth);
  return globalState.__stelinkAuth;
}
