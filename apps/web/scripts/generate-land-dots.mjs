// Samples the land mass on an even grid and writes the points the globe draws.
// Run with: pnpm --filter @stelink/web generate:globe
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { geoContains } from "d3-geo";
import { feature } from "topojson-client";

const require = createRequire(import.meta.url);
const topology = JSON.parse(readFileSync(require.resolve("world-atlas/land-110m.json"), "utf8"));
const land = feature(topology, topology.objects.land);

const STEP = 1.7; // degrees of latitude between rows
const points = [];
for (let lat = -58; lat <= 84; lat += STEP) {
  // Fewer columns near the poles keeps the dot density even on the sphere.
  const columns = Math.max(1, Math.round((360 / STEP) * Math.cos((lat * Math.PI) / 180)));
  for (let i = 0; i < columns; i++) {
    const lng = -180 + (360 * (i + 0.5)) / columns;
    if (geoContains(land, [lng, lat])) points.push(Math.round(lng * 10) / 10, Math.round(lat * 10) / 10);
  }
}

writeFileSync(
  new URL("../src/components/globe/land-dots.generated.json", import.meta.url),
  JSON.stringify(points),
);
console.log(`wrote ${points.length / 2} land dots`);
