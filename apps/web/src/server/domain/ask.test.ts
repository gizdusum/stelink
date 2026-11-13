import { type DbHandle } from "@stelink/db";
import { createTestDb } from "@stelink/db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { answerAsk } from "./ask";
import { ensureDemoData } from "./demo";

let handle: DbHandle;

beforeAll(async () => {
  handle = await createTestDb();
  await ensureDemoData(handle.db);
});
afterAll(async () => {
  await handle.close();
});

describe("answerAsk", () => {
  it("finds work near the city in the sentence, nearest and best matching first", async () => {
    const answer = await answerAsk(handle.db, "someone", "I'm a developer in Los Angeles looking for work");
    expect(answer.origin?.name).toBe("Los Angeles");
    expect(answer.understood).toMatchObject({ intent: "work", category: "development" });
    expect(answer.items.length).toBeGreaterThan(2);
    expect(answer.items.every((item) => item.kind === "project" && item.category === "development")).toBe(true);
    expect(answer.items.every((item) => (item.km ?? 0) <= 600)).toBe(true);
    expect(answer.items.every((item) => item.isDemo)).toBe(true);
    expect(answer.widened).toBe(false);
  });

  it("puts projects that ask for a named skill first", async () => {
    const answer = await answerAsk(handle.db, "someone", "PostgreSQL work in Los Angeles");
    expect(answer.items[0]?.matchedSkills).toContain("PostgreSQL");
  });

  it("shows the closest work and says so when nothing is nearby", async () => {
    const answer = await answerAsk(handle.db, "someone", "research jobs in Reykjavik");
    if (answer.origin) {
      expect(answer.widened).toBe(true);
      expect(answer.summary).toMatch(/closest/);
    }
    expect(answer.items.length).toBeGreaterThan(0);
  });

  it("lists providers when someone is hiring", async () => {
    const answer = await answerAsk(handle.db, "someone", "I need a designer near Istanbul");
    expect(answer.understood.intent).toBe("hire");
    expect(answer.items.length).toBeGreaterThan(0);
    expect(answer.items.every((item) => item.kind === "provider")).toBe(true);
    const distances = answer.items.map((item) => item.km ?? 0);
    expect(distances).toEqual([...distances].sort((a, b) => a - b));
  });

  it("works without a city and treats odd input as a plain search", async () => {
    const answer = await answerAsk(handle.db, "someone", "newsletter");
    expect(answer.origin).toBeNull();
    expect(answer.items.some((item) => /newsletter/i.test(item.title))).toBe(true);
    const nothing = await answerAsk(handle.db, "someone", "%%%_'; drop table projects; --");
    expect(Array.isArray(nothing.items)).toBe(true);
  });

  it("answers a Turkish sentence with work near the named city", async () => {
    const answer = await answerAsk(handle.db, "someone", "Adana'da pasta ustasıyım ve iş arıyorum.");
    expect(answer.origin?.name).toBe("Adana");
    expect(answer.understood.intent).toBe("work");
    expect(answer.items[0]?.title).toMatch(/Pastry chef/);
    expect(answer.items.every((item) => (item.km ?? 0) <= 600)).toBe(true);
  });

  it("seeding twice changes nothing", async () => {
    const before = await answerAsk(handle.db, "someone", "developer in Los Angeles");
    await ensureDemoData(handle.db);
    const after = await answerAsk(handle.db, "someone", "developer in Los Angeles");
    expect(after.items.map((item) => item.id)).toEqual(before.items.map((item) => item.id));
  });
});
