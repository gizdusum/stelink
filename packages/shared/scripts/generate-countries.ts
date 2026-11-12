// Generates src/countries.generated.ts from the `world-countries` dataset.
// Run with: pnpm --filter @stelink/shared generate:countries
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";

type Raw = { cca2: string; name: { common: string }; latlng: [number, number]; independent?: boolean };
const require = createRequire(import.meta.url);
const raw = require("world-countries") as Raw[];

const rows = raw
  .filter((c) => c.cca2 && Array.isArray(c.latlng) && c.latlng.length === 2)
  .map((c) => ({ code: c.cca2, name: c.name.common, lat: c.latlng[0], lng: c.latlng[1] }))
  .sort((a, b) => a.name.localeCompare(b.name, "en"));

const body = rows
  .map((r) => `  { code: ${JSON.stringify(r.code)}, name: ${JSON.stringify(r.name)}, lat: ${r.lat}, lng: ${r.lng} },`)
  .join("\n");

writeFileSync(
  new URL("../src/countries.generated.ts", import.meta.url),
  `// GENERATED FILE — do not edit. Source: world-countries (ODbL). See scripts/generate-countries.ts\n` +
    `export type Country = { code: string; name: string; lat: number; lng: number };\n\n` +
    `export const COUNTRIES: readonly Country[] = [\n${body}\n];\n`,
);
console.log(`wrote ${rows.length} countries`);
