import { describe, expect, it } from "vitest";
import { formatKickoff, parseKickoff } from "./kickoff";

describe("parseKickoff", () => {
  it("turns a local time and browser offset into the right instant", () => {
    // Istanbul is UTC+3, so getTimezoneOffset() is -180.
    expect(parseKickoff("2026-12-15T10:00", "-180")?.toISOString()).toBe("2026-12-15T07:00:00.000Z");
    expect(parseKickoff("2026-12-15T10:00", "300")?.toISOString()).toBe("2026-12-15T15:00:00.000Z");
  });
  it("treats empty as no kickoff and junk as invalid", () => {
    expect(parseKickoff("  ", "0")).toBeNull();
    expect(Number.isNaN(parseKickoff("tomorrow", "0")?.getTime())).toBe(true);
    expect(Number.isNaN(parseKickoff("2026-12-15T10:00", "9999")?.getTime())).toBe(true);
  });
});

describe("formatKickoff", () => {
  it("shows the time in the viewer's zone and names the zone", () => {
    expect(formatKickoff(new Date("2026-12-15T07:00:00Z"), "Europe/Istanbul")).toBe("Tue, 15 Dec 2026, 10:00 (Europe/Istanbul)");
    expect(formatKickoff(new Date("2026-12-15T07:00:00Z"), "Not/AZone")).toContain("(UTC)");
  });
});
