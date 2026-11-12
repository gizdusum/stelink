import { describe, expect, it } from "vitest";
import { formatBudgetRange, formatUsd, minorToDecimalString, parseAmountToMinor } from "./money";

describe("parseAmountToMinor", () => {
  it("parses whole and fractional amounts exactly", () => {
    expect(parseAmountToMinor("1200")).toBe(120000);
    expect(parseAmountToMinor("1200.5")).toBe(120050);
    expect(parseAmountToMinor("0.07")).toBe(7);
    expect(parseAmountToMinor(" 1,250.99 ")).toBe(125099);
  });

  it("does not suffer from floating point drift", () => {
    expect(parseAmountToMinor("0.29")).toBe(29);
    expect(parseAmountToMinor("1.15")).toBe(115);
    expect(parseAmountToMinor("4.35")).toBe(435);
  });

  it("rejects malformed, negative and over-precise input", () => {
    for (const bad of ["", "abc", "-5", "1.234", "1e3", "12.", ".5", "1 000", "99999999999"]) {
      expect(parseAmountToMinor(bad)).toBeNull();
    }
  });
});

describe("formatting", () => {
  it("round-trips through decimal strings", () => {
    expect(minorToDecimalString(120050)).toBe("1200.50");
    expect(minorToDecimalString(7)).toBe("0.07");
    expect(parseAmountToMinor(minorToDecimalString(987654))).toBe(987654);
  });

  it("formats USD for display", () => {
    expect(formatUsd(120000)).toBe("$1,200");
    expect(formatUsd(120050)).toBe("$1,200.50");
    expect(formatBudgetRange(50000, 150000)).toBe("$500 – $1,500");
    expect(formatBudgetRange(50000, 50000)).toBe("$500");
  });
});
