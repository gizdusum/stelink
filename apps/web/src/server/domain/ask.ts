import type { Db } from "@stelink/db";
import { CATEGORY_LABELS, findCountry } from "@stelink/shared";
import { parseAsk, type ParsedAsk } from "@stelink/shared/ask";
import { distanceKm } from "@stelink/shared/cities";
import { listProviders } from "./profiles";
import { CITY_RADIUS_KM, listOpenProjects } from "./projects";

export type AskItem = {
  id: string;
  kind: "project" | "provider";
  title: string;
  /** One short line: price and field for a project, headline for a person. */
  meta: string;
  place: string;
  /** Kilometres from the city that was asked about, when there was one. */
  km: number | null;
  skills: string[];
  matchedSkills: string[];
  category: string | null;
  isDemo: boolean;
  lat: number;
  lng: number;
};

export type AskAnswer = {
  understood: { intent: ParsedAsk["intent"]; city: string | null; category: string | null; skills: string[]; keywords: string[] };
  /** Where the globe should fly to. Null means: stay on the whole Earth. */
  origin: { name: string; lat: number; lng: number } | null;
  /** True when nothing was close enough and the nearest results are shown instead. */
  widened: boolean;
  summary: string;
  items: AskItem[];
};

const MAX_ITEMS = 8;
const fold = (value: string) => value.toLowerCase();
const dollars = (minor: number) => `$${Math.round(minor / 100).toLocaleString("en-US")}`;

const ROLE_WORDS: Record<string, RegExp> = {
  development: /develop|engineer|full-stack|mobile|software/i,
  design: /design|brand|illustrat/i,
  translation: /translat|locali/i,
  marketing: /market|growth/i,
  writing: /writer|editor|content/i,
  research: /research|analyst/i,
};

function overlap(have: string[], want: string[]): string[] {
  const wanted = new Set(want.map(fold));
  return have.filter((skill) => wanted.has(fold(skill)));
}

/** Answers a plain-language search with places to show on the globe. */
export async function answerAsk(db: Db, viewerId: string, text: string): Promise<AskAnswer> {
  const ask = parseAsk(text);
  const origin = ask.city;
  const understood = {
    intent: ask.intent,
    city: origin ? origin.name : null,
    category: ask.category,
    skills: ask.skills,
    keywords: ask.keywords,
  };
  const field = ask.category ? CATEGORY_LABELS[ask.category].toLowerCase() : null;
  let items: AskItem[] = [];

  if (ask.intent === "hire") {
    const people = (await listProviders(db)).filter((person) => person.userId !== viewerId && person.lat !== null && person.lng !== null);
    const role = ask.category ? ROLE_WORDS[ask.category] : undefined;
    const scored = people
      .map((person) => {
        const matched = overlap(person.skills, ask.skills);
        const roleFit = role ? role.test(`${person.headline} ${person.skills.join(" ")}`) : true;
        return { person, matched, roleFit, km: origin ? distanceKm(origin, { lat: person.lat as number, lng: person.lng as number }) : null };
      })
      .filter((entry) => entry.roleFit && (ask.skills.length === 0 || entry.matched.length > 0 || Boolean(role)));
    scored.sort((a, b) => b.matched.length - a.matched.length || (a.km ?? 0) - (b.km ?? 0));
    items = scored.slice(0, MAX_ITEMS).map(({ person, matched, km }) => ({
      id: person.userId,
      kind: "provider",
      title: person.displayName,
      meta: person.headline,
      place: [person.cityName, findCountry(person.country)?.name].filter(Boolean).join(", "),
      km: km === null ? null : Math.round(km),
      skills: person.skills.slice(0, 5),
      matchedSkills: matched,
      category: null,
      isDemo: person.isDemo,
      lat: person.lat as number,
      lng: person.lng as number,
    }));
    const who = field ? `${field} ${items.length === 1 ? "provider" : "providers"}` : items.length === 1 ? "provider" : "providers";
    return {
      understood,
      origin: origin ? { name: origin.name, lat: origin.lat, lng: origin.lng } : null,
      widened: false,
      summary:
        items.length === 0
          ? "No providers match that yet. Try a different field or skill."
          : origin
            ? `${items.length} ${who}, nearest to ${origin.name} first. Providers work remotely.`
            : `${items.length} ${who} around the world.`,
      items,
    };
  }

  const keyword = ask.keywords[0];
  let pool = await listOpenProjects(db, { category: ask.category ?? undefined, q: keyword }, viewerId, 100);
  // A keyword that matches nothing should not hide everything near the city.
  if (pool.length === 0 && keyword) pool = await listOpenProjects(db, { category: ask.category ?? undefined }, viewerId, 100);
  const located = pool
    .filter((project) => project.lat !== null && project.lng !== null && project.clientId !== viewerId)
    .map((project) => ({
      project,
      matched: overlap(project.skills, ask.skills),
      km: origin ? distanceKm(origin, { lat: project.lat as number, lng: project.lng as number }) : null,
    }));
  let chosen = located;
  let widened = false;
  if (origin) {
    chosen = located.filter((entry) => (entry.km ?? 0) <= CITY_RADIUS_KM);
    if (chosen.length === 0) {
      widened = located.length > 0;
      chosen = [...located].sort((a, b) => (a.km ?? 0) - (b.km ?? 0)).slice(0, 5);
    }
  }
  // Named skills first, then briefs whose title carries the search word, then the nearest.
  const inTitle = (title: string) => (keyword && title.toLowerCase().includes(keyword.toLowerCase()) ? 1 : 0);
  chosen.sort(
    (a, b) =>
      b.matched.length - a.matched.length ||
      inTitle(b.project.title) - inTitle(a.project.title) ||
      (a.km ?? 0) - (b.km ?? 0),
  );
  items = chosen.slice(0, MAX_ITEMS).map(({ project, matched, km }) => ({
    id: project.id,
    kind: "project",
    title: project.title,
    meta:
      project.budgetMinMinor === project.budgetMaxMinor
        ? `${dollars(project.budgetMinMinor)} · ${CATEGORY_LABELS[project.category]}`
        : `${dollars(project.budgetMinMinor)} – ${dollars(project.budgetMaxMinor)} · ${CATEGORY_LABELS[project.category]}`,
    place: [project.clientName, project.locationName].filter(Boolean).join(" · "),
    km: km === null ? null : Math.round(km),
    skills: project.skills.slice(0, 5),
    matchedSkills: matched,
    category: project.category,
    isDemo: project.isDemo,
    lat: project.lat as number,
    lng: project.lng as number,
  }));
  const what = `${field ? `${field} ` : ""}${items.length === 1 ? "project" : "projects"}`;
  return {
    understood,
    origin: origin ? { name: origin.name, lat: origin.lat, lng: origin.lng } : null,
    widened,
    summary:
      items.length === 0
        ? "No open work matches that yet. Try another city, field or skill."
        : widened && origin
          ? `Nothing within ${CITY_RADIUS_KM} km of ${origin.name} yet. These ${items.length} are the closest.`
          : origin
            ? `${items.length} open ${what} within ${CITY_RADIUS_KM} km of ${origin.name}.`
            : `${items.length} open ${what}. Name a city to fly there.`,
    items,
  };
}
