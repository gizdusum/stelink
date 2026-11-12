import type { Profile, Project } from "@stelink/db";
import { describe, expect, it } from "vitest";
import { rankProviders, scoreProvider, utcOffsetMinutes } from "./matching";

const at = new Date("2026-01-15T12:00:00Z");

function profile(overrides: Partial<Profile>): Profile {
  return {
    userId: "p",
    displayName: "Person",
    headline: "",
    bio: "",
    country: "TR",
    timezone: "Europe/Istanbul",
    languages: ["English"],
    skills: [],
    isClient: false,
    isProvider: true,
    cityId: null,
    cityName: null,
    lat: null,
    lng: null,
    isDemo: false,
    createdAt: at,
    updatedAt: at,
    ...overrides,
  };
}

const project = {
  clientId: "client",
  category: "design",
  skills: ["Figma", "Webflow", "Branding"],
} as Project;
const client = profile({ userId: "client", isProvider: false, isClient: true, languages: ["English", "Turkish"] });

describe("matching", () => {
  it("reads UTC offsets, including half hours", () => {
    expect(utcOffsetMinutes("Europe/Istanbul", at)).toBe(180);
    expect(utcOffsetMinutes("Asia/Kolkata", at)).toBe(330);
    expect(utcOffsetMinutes("America/Sao_Paulo", at)).toBe(-180);
    expect(utcOffsetMinutes("UTC", at)).toBe(0);
    expect(utcOffsetMinutes("Not/AZone", at)).toBeNull();
  });

  it("explains every point it gives", () => {
    const designer = profile({ userId: "a", headline: "Brand designer", skills: ["figma", "Branding"], country: "TR" });
    const match = scoreProvider(project, client, designer, at);
    expect(match.reasons).toEqual([
      "Has 2 of the 3 skills you asked for: Figma, Branding",
      "Works in design",
      "You both speak English",
      "Same time zone as you",
      "Based in your country",
    ]);
    expect(match.score).toBe(37 + 15 + 10 + 15 + 5);
  });

  it("gives nothing for nothing in common", () => {
    const stranger = profile({ userId: "b", headline: "Accountant", skills: ["Excel"], languages: ["Japanese"], timezone: "Asia/Tokyo", country: "JP" });
    expect(scoreProvider(project, client, stranger, at)).toMatchObject({ score: 7, reasons: ["6 h from your time zone"] });
  });

  it("ranks by fit, drops zero scores and never suggests the client", () => {
    const strong = profile({ userId: "strong", headline: "Designer", skills: ["Figma", "Webflow", "Branding"] });
    const weak = profile({ userId: "weak", skills: ["Figma"], languages: ["German"], timezone: "America/Los_Angeles", country: "US" });
    const none = profile({ userId: "none", languages: ["Korean"], timezone: "Pacific/Auckland", country: "NZ" });
    const ranked = rankProviders(project, client, [weak, none, client, strong], 5, at);
    expect(ranked.map((match) => match.provider.userId)).toEqual(["strong", "weak"]);
    expect(ranked[0]?.reasons[0]).toBe("Has every skill you asked for: Figma, Webflow, Branding");
  });
});
