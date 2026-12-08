import { describe, expect, it } from "vitest";
import { parseAsk } from "./ask";

describe("parseAsk", () => {
  it("understands a provider looking for work in a city", () => {
    const ask = parseAsk("I'm a developer in Los Angeles looking for work");
    expect(ask.intent).toBe("work");
    expect(ask.city?.name).toBe("Los Angeles");
    expect(ask.category).toBe("development");
  });

  it("understands someone hiring", () => {
    const ask = parseAsk("I need a designer near Istanbul");
    expect(ask.intent).toBe("hire");
    expect(ask.city?.name).toBe("Istanbul");
    expect(ask.category).toBe("design");
  });

  it("handles city nicknames, lower case and accents", () => {
    expect(parseAsk("react jobs in nyc").city?.name).toBe("New York City");
    expect(parseAsk("translator jobs sao paulo").city?.name).toBe("São Paulo");
    expect(parseAsk("developer in LA").city?.name).toBe("Los Angeles");
  });

  it("does not mistake ordinary words for cities", () => {
    expect(parseAsk("a nice mobile developer job").city).toBeNull();
    expect(parseAsk("looking for work").city).toBeNull();
    expect(parseAsk("designer in Nice").city?.name).toBe("Nice");
  });

  it("picks out named skills and prefers the specific one", () => {
    const ask = parseAsk("React Native and TypeScript work in Berlin");
    expect(ask.skills).toEqual(["React Native", "TypeScript"]);
    expect(ask.city?.name).toBe("Berlin");
  });

  it("falls back to keywords when nothing else is recognised", () => {
    const ask = parseAsk("bakery ordering page");
    expect(ask.category).toBeNull();
    expect(ask.keywords).toContain("bakery");
  });

  it("understands Turkish sentences and place suffixes", () => {
    const baker = parseAsk("Adana'da pasta ustasıyım ve iş arıyorum.");
    expect(baker.intent).toBe("work");
    expect(baker.city?.name).toBe("Adana");
    expect(baker.keywords).toContain("pastry");
    expect(baker.keywords).not.toContain("adana");

    const dev = parseAsk("İstanbul'da yazılım geliştiriciyim, iş arıyorum");
    expect(dev).toMatchObject({ intent: "work", category: "development" });
    expect(dev.city?.name).toBe("Istanbul");

    const hire = parseAsk("Ankara'da bir çevirmen arıyorum");
    expect(hire).toMatchObject({ intent: "hire", category: "translation" });
    expect(hire.city?.name).toBe("Ankara");

    expect(parseAsk("izmirde tasarımcı lazım").city?.name).toBe("İzmir");
  });

  it("survives empty and very long input", () => {
    expect(parseAsk("   ").city).toBeNull();
    expect(parseAsk("x".repeat(5000)).keywords.length).toBeLessThanOrEqual(4);
  });

  it("ignores sentence punctuation in keywords", () => {
    expect(parseAsk("İstanbul'da pasta ustasıyım ve iş arıyorum.").keywords).toEqual(["pastry"]);
    expect(parseAsk("node.js developer jobs in Berlin.").skills.length + parseAsk("node.js developer jobs in Berlin.").keywords.length).toBeGreaterThan(0);
  });
});
