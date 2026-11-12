import { describe, expect, it } from "vitest";
import { distanceKm, findCity, searchCities } from "./cities";

describe("cities", () => {
  it("finds cities by prefix, ignoring accents and case", () => {
    expect(searchCities("istan")[0]?.name).toBe("Istanbul");
    expect(searchCities("sao pau")[0]?.name).toBe("São Paulo");
    expect(searchCities("a")).toEqual([]);
    expect(searchCities("zzzzzz")).toEqual([]);
  });

  it("looks up by id and measures distance", () => {
    const istanbul = findCity("745044");
    const berlin = findCity("2950159");
    expect(istanbul?.country).toBe("TR");
    expect(findCity("nope")).toBeUndefined();
    const km = distanceKm(istanbul!, berlin!);
    expect(km).toBeGreaterThan(1650);
    expect(km).toBeLessThan(1800);
  });
});
