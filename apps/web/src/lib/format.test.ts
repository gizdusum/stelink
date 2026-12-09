import { describe, expect, it } from "vitest";
import { formatDays } from "./format";

describe("formatDays", () => {
  it("uses the singular for one day", () => {
    expect(formatDays(1)).toBe("1 day");
  });
  it("uses the plural otherwise", () => {
    expect(formatDays(3)).toBe("3 days");
  });
});
