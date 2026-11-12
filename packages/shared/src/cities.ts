import { CITY_ROWS } from "./cities.generated";

export type City = { id: string; name: string; country: string; lat: number; lng: number };

function toCity(row: (typeof CITY_ROWS)[number]): City {
  return { id: row[0], name: row[1], country: row[2], lat: row[3], lng: row[4] };
}

const BY_ID = new Map<string, City>(CITY_ROWS.map((row) => [row[0], toCity(row)]));

export function findCity(id: string | null | undefined): City | undefined {
  return id ? BY_ID.get(id) : undefined;
}

const fold = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ı/g, "i")
    .toLowerCase();

/** Prefix matches first, then substring matches; larger cities first within each group. */
export function searchCities(query: string, limit = 8): City[] {
  const needle = fold(query.trim());
  if (needle.length < 2) return [];
  const starts: City[] = [];
  const contains: City[] = [];
  for (const row of CITY_ROWS) {
    const name = fold(row[1]);
    if (name.startsWith(needle)) starts.push(toCity(row));
    else if (name.includes(needle)) contains.push(toCity(row));
    if (starts.length >= limit) break;
  }
  return [...starts, ...contains].slice(0, limit);
}

/** Great-circle distance in kilometres. */
export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}
