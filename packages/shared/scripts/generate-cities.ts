// Generates src/cities.generated.ts: cities with at least 250,000 people.
// Source: all-the-cities (GeoNames, CC BY 4.0). Run: pnpm --filter @stelink/shared generate:cities
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";

type Raw = { cityId: number; name: string; country: string; population: number; loc: { coordinates: [number, number] } };
const require = createRequire(import.meta.url);
const raw = require("all-the-cities") as Raw[];

const rows = raw
  .filter((city) => city.population >= 250_000 && city.country && city.loc?.coordinates?.length === 2)
  .sort((a, b) => b.population - a.population)
  .map((city) => ({
    id: String(city.cityId),
    name: city.name,
    country: city.country,
    lat: Math.round(city.loc.coordinates[1] * 1000) / 1000,
    lng: Math.round(city.loc.coordinates[0] * 1000) / 1000,
  }));

const body = rows.map((r) => `  [${JSON.stringify(r.id)}, ${JSON.stringify(r.name)}, ${JSON.stringify(r.country)}, ${r.lat}, ${r.lng}],`).join("\n");
writeFileSync(
  new URL("../src/cities.generated.ts", import.meta.url),
  `// GENERATED FILE — do not edit. Source: all-the-cities / GeoNames (CC BY 4.0). Ordered by population.\n` +
    `export const CITY_ROWS: readonly (readonly [id: string, name: string, country: string, lat: number, lng: number])[] = [\n${body}\n];\n`,
);
console.log(`wrote ${rows.length} cities`);
