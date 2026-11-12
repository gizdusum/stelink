import { z } from "zod";
import { PROJECT_CATEGORIES } from "./catalog";
import { isCountryCode } from "./countries";
import { parseAmountToMinor } from "./money";

const collapse = (value: string) => value.replace(/\s+/g, " ").trim();

/** Splits "React, TypeScript; figma" into a clean, de-duplicated tag list. */
export function parseTagList(input: string, max: number): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of input.split(/[,;\n]/)) {
    const tag = collapse(part).slice(0, 40);
    const key = tag.toLowerCase();
    if (!tag || seen.has(key)) continue;
    seen.add(key);
    out.push(tag);
    if (out.length >= max) break;
  }
  return out;
}

const tagList = (max: number) =>
  z.preprocess(
    (value) => (typeof value === "string" ? parseTagList(value, max + 1) : Array.isArray(value) ? value : []),
    z.array(z.string().min(1).max(40)).max(max, `Use at most ${max} items.`),
  );

/** Form fields that were not submitted (for example an unselected <select>) become "". */
const text = () => z.preprocess((value) => (typeof value === "string" ? value : ""), z.string());

/** Run a cross-field rule even when another field already failed, so all errors show at once. */
const always = { when: (payload: { value: unknown }) => typeof payload.value === "object" && payload.value !== null };

const checkbox = z.preprocess((value) => value === true || value === "on" || value === "true", z.boolean());

function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export const signUpSchema = z.object({
  name: text().transform(collapse).pipe(z.string().min(2, "Enter your name.").max(60)),
  email: text().pipe(z.string().trim().toLowerCase()).pipe(z.email("Enter a valid email address.").max(254)),
  password: text()
    .pipe(z.string()
    .min(10, "Use at least 10 characters.")
    .max(128, "Use at most 128 characters.")),
});
export type SignUpInput = z.infer<typeof signUpSchema>;

export const signInSchema = z.object({
  email: text().pipe(z.string().trim().toLowerCase()).pipe(z.email("Enter a valid email address.").max(254)),
  password: text().pipe(z.string().min(1, "Enter your password.").max(128)),
});
export type SignInInput = z.infer<typeof signInSchema>;

export const profileSchema = z
  .object({
    displayName: text().transform(collapse).pipe(z.string().min(2, "Enter a display name.").max(60)),
    headline: text().transform(collapse).pipe(z.string().max(120)),
    bio: text().pipe(z.string().trim().max(2000, "Keep the bio under 2,000 characters.")),
    country: text().pipe(z.string().trim().toUpperCase().refine(isCountryCode, "Choose a country.")),
    timezone: text().pipe(
      z
        .string()
        .trim()
        .max(64)
        .refine((value) => value !== "" && isTimeZone(value), "Choose a time zone."),
    ),
    languages: tagList(8),
    skills: tagList(20),
    /** Id from the bundled city list, or empty for "not set". */
    cityId: text().pipe(z.string().trim().max(12).regex(/^\d*$/, "Choose a city from the list.")),
    isClient: checkbox,
    isProvider: checkbox,
  })
  .refine((value) => value.isClient || value.isProvider, {
    path: ["isProvider"],
    message: "Choose at least one: hiring or offering services.",
    ...always,
  });
export type ProfileInput = z.infer<typeof profileSchema>;

const amount = text().transform((value, ctx) => {
    const minor = parseAmountToMinor(value);
    if (minor === null || minor <= 0) {
      ctx.addIssue({ code: "custom", message: "Enter an amount like 1500 or 1500.50." });
      return z.NEVER;
    }
    return minor;
  });

const optionalDate = text().transform((raw, ctx) => {
    const value = raw.trim();
    if (value === "") return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00Z`))) {
      ctx.addIssue({ code: "custom", message: "Enter a valid date." });
      return z.NEVER;
    }
    return value;
  });

export const projectSchema = z
  .object({
    title: text().transform(collapse).pipe(z.string().min(5, "Use at least 5 characters.").max(120)),
    description: text().pipe(
      z
        .string()
        .trim()
        .min(30, "Describe the work in at least 30 characters.")
        .max(5000, "Keep the description under 5,000 characters."),
    ),
    category: z.enum(PROJECT_CATEGORIES, "Choose a category."),
    budgetMin: amount,
    budgetMax: amount,
    deadline: optionalDate,
    skills: tagList(12),
    remoteOk: checkbox,
  })
  .refine(
    (value) =>
      typeof value.budgetMin !== "number" || typeof value.budgetMax !== "number" || value.budgetMax >= value.budgetMin,
    { path: ["budgetMax"], message: "Maximum budget must be at least the minimum.", ...always },
  );
export type ProjectInput = z.infer<typeof projectSchema>;

export const proposalSchema = z.object({
  amount,
  durationDays: text().transform((value, ctx) => {
    const days = Number(value.trim());
    if (!/^\d{1,3}$/.test(value.trim()) || days < 1 || days > 365) {
      ctx.addIssue({ code: "custom", message: "Enter a number of days between 1 and 365." });
      return z.NEVER;
    }
    return days;
  }),
  message: text().pipe(
    z
      .string()
      .trim()
      .min(20, "Say a little more about how you would do the work (20 characters or more).")
      .max(2000, "Keep the message under 2,000 characters."),
  ),
});
export type ProposalInput = z.infer<typeof proposalSchema>;

export const projectFiltersSchema = z.object({
  q: z.string().trim().max(80).optional().catch(undefined),
  category: z.enum(PROJECT_CATEGORIES).optional().catch(undefined),
  /** City id: show work within reach of this city. */
  city: z.string().regex(/^\d{1,12}$/).optional().catch(undefined),
});
export type ProjectFilters = z.infer<typeof projectFiltersSchema>;

/** Flattens a ZodError into `{ field: firstMessage }` for form display. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    if (!(key in out)) out[key] = issue.message;
  }
  return out;
}
