import { findCountry } from "@stelink/shared";

const DATE = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });

export function formatDate(value: Date | string | null | undefined): string {
  if (!value) return "";
  const date = typeof value === "string" ? new Date(`${value}T00:00:00Z`) : value;
  return Number.isNaN(date.getTime()) ? "" : DATE.format(date);
}

export function countryName(code: string): string {
  return findCountry(code)?.name ?? code;
}

type ConsoleParams = { mode?: "work" | "hire"; q?: string; category?: string; city?: string; p?: string };

/** Builds a console URL, leaving out defaults so links stay short and shareable. */
export function consoleHref(params: ConsoleParams): string {
  const search = new URLSearchParams();
  if (params.mode === "hire") search.set("mode", "hire");
  if (params.q) search.set("q", params.q);
  if (params.category) search.set("category", params.category);
  if (params.city) search.set("city", params.city);
  if (params.p) search.set("p", params.p);
  const query = search.toString();
  return query ? `/console?${query}` : "/console";
}

/** Small, stable offset so projects from the same country do not stack on one point. */
export function pinOffset(id: string): [number, number] {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) | 0;
  const angle = ((hash & 0xffff) / 0xffff) * Math.PI * 2;
  const radius = 0.8 + (((hash >>> 16) & 0xff) / 255) * 2.4;
  return [Math.cos(angle) * radius, Math.sin(angle) * radius];
}

/** "1 day", "3 days". */
export function formatDays(days: number): string {
  return `${days} ${days === 1 ? "day" : "days"}`;
}
