"use client";

import { Globe, type GlobeArc, type GlobePin } from "@/components/globe/Globe";
import { COLORS } from "@/lib/colors";

// Illustrative places only: this globe decorates the page and does not show live data.
const PLACES: Record<string, [number, number]> = {
  istanbul: [28.97, 41.01],
  lagos: [3.38, 6.52],
  saoPaulo: [-46.63, -23.55],
  berlin: [13.4, 52.52],
  nairobi: [36.82, -1.29],
  manila: [120.98, 14.6],
  mexicoCity: [-99.13, 19.43],
  bengaluru: [77.59, 12.97],
  toronto: [-79.38, 43.65],
  jakarta: [106.85, -6.21],
};

const ROUTES: [keyof typeof PLACES, keyof typeof PLACES, string][] = [
  ["istanbul", "berlin", COLORS.mint],
  ["lagos", "toronto", COLORS.teal],
  ["saoPaulo", "istanbul", COLORS.violet],
  ["nairobi", "bengaluru", COLORS.amber],
  ["manila", "jakarta", COLORS.sky],
  ["mexicoCity", "saoPaulo", COLORS.coral],
  ["bengaluru", "berlin", COLORS.lime],
];

const pinColors = [COLORS.mint, COLORS.teal, COLORS.violet, COLORS.amber, COLORS.sky, COLORS.coral, COLORS.lime];

const pins: GlobePin[] = Object.entries(PLACES).map(([id, [lng, lat]], index) => ({
  id,
  lng,
  lat,
  label: "",
  color: pinColors[index % pinColors.length] ?? COLORS.mint,
}));

const arcs: GlobeArc[] = ROUTES.map(([from, to, color]) => ({
  from: PLACES[from] as [number, number],
  to: PLACES[to] as [number, number],
  color,
}));

export function HeroGlobe() {
  return <Globe pins={pins} arcs={arcs} interactive={false} seal initialCenter={[18, 24]} />;
}
