// Generates the two data files the globe draws:
//   land-dots.generated.json  evenly spaced points on land
//   borders.generated.json    coastlines and country borders as line strings
// Source: world-atlas (Natural Earth, public domain).
// Run with: pnpm --filter @stelink/web generate:globe
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { geoContains } from "d3-geo";
import { feature, mesh } from "topojson-client";

const require = createRequire(import.meta.url);
const read = (file) => JSON.parse(readFileSync(require.resolve(`world-atlas/${file}`), "utf8"));
const out = (name) => new URL(`../src/components/globe/${name}`, import.meta.url);

const landTopology = read("land-110m.json");
const land = feature(landTopology, landTopology.objects.land);

const STEP = 1.2; // degrees of latitude between rows
const points = [];
for (let lat = -58; lat <= 84; lat += STEP) {
  // Fewer columns near the poles keeps the dot density even on the sphere.
  const columns = Math.max(1, Math.round((360 / STEP) * Math.cos((lat * Math.PI) / 180)));
  for (let i = 0; i < columns; i++) {
    const lng = -180 + (360 * (i + 0.5)) / columns;
    if (geoContains(land, [lng, lat])) points.push(Math.round(lng * 10) / 10, Math.round(lat * 10) / 10);
  }
}
writeFileSync(out("land-dots.generated.json"), JSON.stringify(points));

const countries = read("countries-110m.json");
const lines = mesh(countries, countries.objects.countries).coordinates.map((line) =>
  line.flatMap(([lng, lat]) => [Math.round(lng * 100) / 100, Math.round(lat * 100) / 100]),
);
writeFileSync(out("borders.generated.json"), JSON.stringify(lines));

console.log(`wrote ${points.length / 2} land dots and ${lines.length} border lines (${lines.reduce((n, l) => n + l.length / 2, 0)} points)`);
