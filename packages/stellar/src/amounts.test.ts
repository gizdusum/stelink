import { describe, expect, it } from "vitest";
import { addBasisPoints, amountToStroops, displayAmount, minorToStellarAmount, sameAmount, stroopsToAmount } from "./amounts";

describe("stellar amounts", () => {
  it("converts cents to seven-decimal strings exactly", () => {
    expect(minorToStellarAmount(1)).toBe("0.0100000");
    expect(minorToStellarAmount(123456)).toBe("1234.5600000");
    expect(minorToStellarAmount(999_999_999)).toBe("9999999.9900000");
    expect(() => minorToStellarAmount(0)).toThrow();
    expect(() => minorToStellarAmount(1.5)).toThrow();
  });

  it("round-trips through stroops and compares by value", () => {
    expect(amountToStroops("339.9313872")).toBe(3_399_313_872n);
    expect(stroopsToAmount(3_399_313_872n)).toBe("339.9313872");
    expect(sameAmount("250", "250.0000000")).toBe(true);
    expect(sameAmount("250", "250.0000001")).toBe(false);
    for (const bad of ["", "-1", "1.12345678", "abc", "1e3"]) expect(() => amountToStroops(bad)).toThrow();
  });

  it("adds a slippage allowance, rounding up", () => {
    expect(addBasisPoints("100", 200)).toBe("102.0000000");
    expect(addBasisPoints("0.0000001", 200)).toBe("0.0000002");
    expect(addBasisPoints("339.9313872", 200)).toBe("346.7300150");
  });

  it("formats for display", () => {
    expect(displayAmount("1234.5000000")).toBe("1,234.5");
    expect(displayAmount("3.0000000")).toBe("3");
    expect(displayAmount("346.7300150")).toBe("346.73");
    expect(displayAmount("0.9999999")).toBe("1");
  });
});
