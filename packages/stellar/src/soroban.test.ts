import { describe, expect, it } from "vitest";
import { fixedToDecimal } from "./soroban";

describe("fixedToDecimal", () => {
  it("formats Reflector's 14-decimal prices", () => {
    expect(fixedToDecimal(11083673000000n)).toBe("0.11083673");
    expect(fixedToDecimal(100114517000000n)).toBe("1.00114517");
    expect(fixedToDecimal(123450000000000000n)).toBe("1234.5");
    expect(fixedToDecimal(0n)).toBe("0");
    expect(fixedToDecimal(-5000000000000n)).toBe("-0.05");
  });
});
