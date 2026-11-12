import { COUNTRIES, type Country } from "./countries.generated";

export { COUNTRIES, type Country };

const BY_CODE = new Map<string, Country>(COUNTRIES.map((c) => [c.code, c]));

export function findCountry(code: string | null | undefined): Country | undefined {
  if (!code) return undefined;
  return BY_CODE.get(code.toUpperCase());
}

export function isCountryCode(code: string): boolean {
  return BY_CODE.has(code);
}
