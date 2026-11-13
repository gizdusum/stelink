"use server";

import { fieldErrors, profileSchema, projectSchema } from "@stelink/shared";
import { parseAsk } from "@stelink/shared/ask";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuth } from "@/server/auth";
import { formValues, type FormState } from "@/lib/form";
import { getDb } from "@/server/db";
import { isDomainError } from "@/server/domain/errors";
import { allow, clientAddress } from "@/server/rate-limit";
import { getProfile, saveProfile } from "@/server/domain/profiles";
import { postProject } from "@/server/flows";
import { getViewer, requireViewer } from "@/server/session";

/** Starts a guest session with a ready-made profile. No email or password involved. */
export async function enterDemoAction(): Promise<void> {
  if (await getViewer()) redirect("/console");
  // Each demo entry creates an account; keep one address from creating them without end.
  if (!allow(`demo:${await clientAddress()}`, 20, 60 * 60_000)) redirect("/sign-up");
  const auth = await getAuth();
  const session = await auth.api.signInAnonymous({ headers: await headers() });
  if (!session?.user?.id) throw new Error("could not start a demo session");
  await saveProfile(
    await getDb(),
    session.user.id,
    profileSchema.parse({
      displayName: "Demo guest",
      headline: "Exploring Stelink",
      bio: "",
      country: "US",
      timezone: "America/Los_Angeles",
      languages: "English",
      skills: "Figma, Next.js, Copywriting",
      cityId: "5391959",
      isClient: "on",
      isProvider: "on",
    }),
  );
  redirect("/console?welcome=demo");
}

const SAMPLE_BRIEF = {
  title: "Landing page for a neighbourhood bakery",
  description:
    "We are opening a second shop and need a simple, warm landing page with our menu, opening hours and an order-ahead form.\n\nDone when the page is live, loads fast on phones and the order form sends us an email.",
  category: "design",
  budgetMin: "40",
  budgetMax: "120",
  deadline: "",
  skills: "Figma, Webflow, Copywriting",
  remoteOk: "on",
};

/** One click for demo guests: posts a ready-made brief so they can go straight to proposals. */
export async function createSampleProjectAction(): Promise<void> {
  const viewer = await requireViewer("/console");
  const db = await getDb();
  if (!(await getProfile(db, viewer.id))) redirect("/console/profile?welcome=1");
  let projectId: string;
  try {
    projectId = (await postProject(db, viewer, projectSchema.parse(SAMPLE_BRIEF), true)).id;
  } catch (error) {
    if (!isDomainError(error)) throw error;
    redirect(`/console?notice=${encodeURIComponent(error.message)}`);
  }
  redirect(`/console/projects/${projectId}`);
}

/**
 * Posts a brief from one free-text sentence. The field and skills are read
 * from the text; the person can edit everything afterwards.
 */
export async function quickBriefAction(_previous: FormState, data: FormData): Promise<FormState> {
  const viewer = await requireViewer("/console");
  const db = await getDb();
  if (!(await getProfile(db, viewer.id))) redirect("/console/profile?welcome=1");
  const text = String(data.get("need") ?? "").trim().replace(/\s+/g, " ");
  const budget = Number(String(data.get("budget") ?? "").replace(/[^0-9.]/g, ""));
  const values = formValues(data);
  if (text.length < 20) return { values, message: "Describe what you need in a sentence or two (at least 20 characters)." };
  if (!Number.isFinite(budget) || budget < 5) return { values, message: "Enter a budget in US dollars, at least 5." };
  const ask = parseAsk(text);
  const firstSentence = text.split(/(?<=[.!?])\s/)[0] ?? text;
  const title = (firstSentence.length > 90 ? `${firstSentence.slice(0, 87).trimEnd()}…` : firstSentence).replace(/[.!?]+$/, "");
  const parsed = projectSchema.safeParse({
    title,
    description: text.length >= 40 ? text : `${text}\n\nPosted from a one-line brief; details to be agreed with the provider.`,
    category: ask.category ?? "other",
    budgetMin: String(Math.max(5, Math.round(budget * 0.7))),
    budgetMax: String(Math.round(budget)),
    deadline: "",
    skills: ask.skills.join(", "),
    remoteOk: "on",
  });
  if (!parsed.success) return { values, message: Object.values(fieldErrors(parsed.error))[0] ?? "That brief could not be posted." };
  let projectId: string;
  try {
    projectId = (await postProject(db, viewer, parsed.data, true)).id;
  } catch (error) {
    if (isDomainError(error)) return { values, message: error.message };
    throw error;
  }
  redirect(`/console/projects/${projectId}`);
}
