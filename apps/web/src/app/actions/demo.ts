"use server";

import { profileSchema, projectSchema } from "@stelink/shared";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuth } from "@/server/auth";
import { getDb } from "@/server/db";
import { getProfile, saveProfile } from "@/server/domain/profiles";
import { postProject } from "@/server/flows";
import { getViewer, requireViewer } from "@/server/session";

/** Starts a guest session with a ready-made profile. No email or password involved. */
export async function enterDemoAction(): Promise<void> {
  if (await getViewer()) redirect("/console");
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
  const project = await postProject(db, viewer, projectSchema.parse(SAMPLE_BRIEF), true);
  redirect(`/console/projects/${project.id}`);
}
