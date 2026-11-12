import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { DbHandle } from "./client";
import { profiles, projects, user } from "./schema";
import { createTestDb } from "./testing";

let handle: DbHandle;

beforeAll(async () => {
  handle = await createTestDb();
  await handle.db.insert(user).values({ id: "u1", name: "Ada", email: "ada@example.com" });
});
afterAll(() => handle.close());

const baseProject = {
  clientId: "u1",
  title: "Logo design",
  description: "A simple wordmark for a new product.",
  category: "design" as const,
  budgetMinMinor: 10000,
  budgetMaxMinor: 20000,
};

describe("database constraints", () => {
  it("applies migrations idempotently", async () => {
    await expect(handle.migrate()).resolves.toBeUndefined();
  });

  it("stores a project with defaults", async () => {
    const [row] = await handle.db.insert(projects).values(baseProject).returning();
    expect(row?.status).toBe("draft");
    expect(row?.currency).toBe("USD");
    expect(row?.skills).toEqual([]);
    expect(row?.id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("rejects an inverted or non-positive budget", async () => {
    await expect(
      handle.db.insert(projects).values({ ...baseProject, budgetMinMinor: 500, budgetMaxMinor: 100 }),
    ).rejects.toThrow();
    await expect(
      handle.db.insert(projects).values({ ...baseProject, budgetMinMinor: 0, budgetMaxMinor: 100 }),
    ).rejects.toThrow();
  });

  it("rejects a project for a user that does not exist", async () => {
    await expect(handle.db.insert(projects).values({ ...baseProject, clientId: "ghost" })).rejects.toThrow();
  });

  it("rejects a profile without a role or with a malformed country", async () => {
    const base = { userId: "u1", displayName: "Ada", country: "TR", timezone: "Europe/Istanbul" };
    await expect(handle.db.insert(profiles).values(base)).rejects.toThrow();
    await expect(
      handle.db.insert(profiles).values({ ...base, isProvider: true, country: "turkey" }),
    ).rejects.toThrow();
    await expect(handle.db.insert(profiles).values({ ...base, isProvider: true })).resolves.toBeDefined();
  });
});
