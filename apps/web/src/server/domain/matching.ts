import type { Profile, Project } from "@stelink/db";
import type { ProjectCategory } from "@stelink/shared";

export type Match = {
  provider: Profile;
  /** 0–100. A sum of the visible reasons, nothing hidden. */
  score: number;
  reasons: string[];
};

const CATEGORY_WORDS: Record<ProjectCategory, string[]> = {
  development: ["develop", "engineer", "code", "react", "next", "node", "typescript", "python", "mobile", "backend", "frontend", "android", "ios"],
  design: ["design", "figma", "brand", "ui", "ux", "illustrat", "webflow"],
  writing: ["writ", "copy", "content", "editor", "blog", "newsletter"],
  marketing: ["market", "growth", "seo", "social", "campaign", "ads", "email"],
  translation: ["translat", "locali", "interpret", "subtitl"],
  research: ["research", "analys", "interview", "survey", "data"],
  other: [],
};

const fold = (value: string) => value.toLowerCase().trim();

/** Minutes east of UTC for a time zone right now, or null if unknown. */
export function utcOffsetMinutes(timeZone: string, at: Date = new Date()): number | null {
  try {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "longOffset" }).formatToParts(at);
    const label = parts.find((part) => part.type === "timeZoneName")?.value ?? "";
    const match = /GMT([+-])(\d{1,2})(?::(\d{2}))?/.exec(label);
    if (!match) return label === "GMT" ? 0 : null;
    const minutes = Number(match[2]) * 60 + Number(match[3] ?? 0);
    return match[1] === "-" ? -minutes : minutes;
  } catch {
    return null;
  }
}

/**
 * Scores how well a provider fits a project. Every point comes from a field
 * the people involved entered themselves, and each one is explained.
 */
export function scoreProvider(project: Project, client: Profile | null, provider: Profile, at: Date = new Date()): Match {
  const reasons: string[] = [];
  let score = 0;

  const providerSkills = provider.skills.map(fold);
  const matched = project.skills.filter((skill) => {
    const wanted = fold(skill);
    return providerSkills.some((have) => have === wanted || have.includes(wanted) || wanted.includes(have));
  });
  if (project.skills.length > 0 && matched.length > 0) {
    score += Math.round((55 * matched.length) / project.skills.length);
    reasons.push(
      matched.length === project.skills.length
        ? `Has every skill you asked for: ${matched.join(", ")}`
        : `Has ${matched.length} of the ${project.skills.length} skills you asked for: ${matched.join(", ")}`,
    );
  }

  const haystack = fold(`${provider.headline} ${provider.skills.join(" ")}`);
  if (CATEGORY_WORDS[project.category].some((word) => haystack.includes(word))) {
    score += 15;
    reasons.push(`Works in ${project.category}`);
  }

  if (client) {
    const clientLanguages = client.languages.map(fold);
    const shared = provider.languages.filter((language) => clientLanguages.includes(fold(language)));
    if (shared.length > 0) {
      score += 10;
      reasons.push(`You both speak ${shared.slice(0, 2).join(" and ")}`);
    }

    const a = utcOffsetMinutes(client.timezone, at);
    const b = utcOffsetMinutes(provider.timezone, at);
    if (a !== null && b !== null) {
      const hours = Math.abs(a - b) / 60;
      if (hours <= 3) {
        score += 15;
        reasons.push(hours === 0 ? "Same time zone as you" : `${trim(hours)} h from your time zone`);
      } else if (hours <= 6) {
        score += 7;
        reasons.push(`${trim(hours)} h from your time zone`);
      }
    }

    if (client.country === provider.country) {
      score += 5;
      reasons.push("Based in your country");
    }
  }

  return { provider, score: Math.min(100, score), reasons };
}

function trim(hours: number): string {
  return Number.isInteger(hours) ? String(hours) : hours.toFixed(1);
}

/** Best matches first. Providers with nothing in common are left out. */
export function rankProviders(
  project: Project,
  client: Profile | null,
  providers: Profile[],
  limit = 5,
  at: Date = new Date(),
): Match[] {
  return providers
    .filter((provider) => provider.userId !== project.clientId)
    .map((provider) => scoreProvider(project, client, provider, at))
    .filter((match) => match.score > 0)
    .sort((a, b) => b.score - a.score || a.provider.displayName.localeCompare(b.provider.displayName))
    .slice(0, limit);
}
