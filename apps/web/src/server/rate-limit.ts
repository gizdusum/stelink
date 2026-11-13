import "server-only";
import { headers } from "next/headers";

// A small in-memory limiter. It is per process, which is enough for the
// single-instance testnet deployment; a shared store replaces it when the app
// runs on more than one instance.

type Bucket = { count: number; resetAt: number };
const state = globalThis as typeof globalThis & { __stelinkLimits?: Map<string, Bucket> };
const buckets = (state.__stelinkLimits ??= new Map<string, Bucket>());

/** True when the caller is within `limit` uses per `windowMs` for this key. */
export function allow(key: string, limit: number, windowMs: number, now = Date.now()): boolean {
  if (buckets.size > 20_000) for (const [name, bucket] of buckets) if (bucket.resetAt <= now) buckets.delete(name);
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  bucket.count += 1;
  return bucket.count <= limit;
}

/** The caller's address as reported by the reverse proxy. */
export async function clientAddress(): Promise<string> {
  const list = await headers();
  return list.get("x-real-ip") ?? list.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
}
