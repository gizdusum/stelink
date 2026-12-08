import { profiles, projects, proposals, schema, type Agreement, type Db, type Project, type Proposal } from "@stelink/db";
import type { ProjectCategory } from "@stelink/shared";
import { findCity } from "@stelink/shared/cities";
import { and, eq } from "drizzle-orm";
import { acceptProposal, confirmAgreement } from "./deals";
import { WORLD_PEOPLE, WORLD_PROJECTS } from "./demo-world";
import { rankProviders } from "./matching";
import { getProfile, listProviders } from "./profiles";

// Sample people and projects so a first-time visitor has something real to
// work with. Everything here is flagged isDemo and labelled "Demo" on screen.

type DemoPerson = {
  id: string;
  name: string;
  headline: string;
  bio: string;
  cityId: string;
  timezone: string;
  languages: string[];
  skills: string[];
  provider: boolean;
};

const CORE_PEOPLE: DemoPerson[] = [
  { id: "demo-amara", name: "Amara Okafor", headline: "Product designer for fintech and marketplaces", bio: "Eight years designing mobile and web products. I work in Figma and hand over build-ready files.", cityId: "2332459", timezone: "Africa/Lagos", languages: ["English"], skills: ["Figma", "UI design", "Design systems", "Webflow"], provider: true },
  { id: "demo-kerem", name: "Kerem Aydın", headline: "Full-stack developer, React and Node", bio: "I build and fix production web apps. Comfortable with payments, testing and performance work.", cityId: "745044", timezone: "Europe/Istanbul", languages: ["Turkish", "English"], skills: ["React", "Next.js", "TypeScript", "Node.js", "Playwright"], provider: true },
  { id: "demo-luiza", name: "Luiza Carvalho", headline: "Translator and localisation lead, PT / EN / ES", bio: "Native Brazilian Portuguese. I localise products, onboarding and help centres with a review pass.", cityId: "3448439", timezone: "America/Sao_Paulo", languages: ["Portuguese", "English", "Spanish"], skills: ["Portuguese", "Spanish", "Localization", "Copywriting"], provider: true },
  { id: "demo-priya", name: "Priya Raman", headline: "Mobile engineer, Android and React Native", bio: "I ship Android and cross-platform apps and enjoy untangling difficult bugs.", cityId: "1277333", timezone: "Asia/Kolkata", languages: ["English", "Hindi"], skills: ["Kotlin", "Android", "React Native", "TypeScript"], provider: true },
  { id: "demo-mateo", name: "Mateo Fernández", headline: "Growth marketer for early-stage products", bio: "Email, social and launch campaigns with clear reporting. Spanish and English.", cityId: "3435910", timezone: "America/Argentina/Buenos_Aires", languages: ["Spanish", "English"], skills: ["Email", "Social", "SEO", "Strategy", "Copywriting"], provider: true },
  { id: "demo-linh", name: "Linh Tran", headline: "User researcher and data analyst", bio: "Interviews, surveys and synthesis. I turn conversations into decisions a team can act on.", cityId: "1566083", timezone: "Asia/Ho_Chi_Minh", languages: ["Vietnamese", "English"], skills: ["User interviews", "Research", "Survey design", "Data analysis"], provider: true },
  { id: "demo-jonas", name: "Jonas Weber", headline: "Technical writer and content editor", bio: "Docs, release notes and long-form content for developer products.", cityId: "2950159", timezone: "Europe/Berlin", languages: ["German", "English"], skills: ["Technical writing", "Copywriting", "Editing", "Newsletter"], provider: true },
  { id: "demo-wanjiru", name: "Wanjiru Kamau", headline: "Brand and web designer", bio: "Identity, landing pages and Webflow builds for small businesses.", cityId: "184745", timezone: "Africa/Nairobi", languages: ["English", "Swahili"], skills: ["Branding", "Webflow", "Figma", "Illustration"], provider: true },
  { id: "demo-northwind", name: "Northwind Coffee", headline: "Independent coffee roaster", bio: "A small roastery selling online and to cafés.", cityId: "6167865", timezone: "America/Toronto", languages: ["English", "French"], skills: [], provider: false },
  { id: "demo-solara", name: "Solara Health", headline: "Clinic booking startup", bio: "We help small clinics take bookings online.", cityId: "3530597", timezone: "America/Mexico_City", languages: ["Spanish", "English"], skills: [], provider: false },
  { id: "demo-paperboat", name: "Paperboat Studio", headline: "Children's book publisher", bio: "A two-person publishing studio.", cityId: "2267057", timezone: "Europe/Lisbon", languages: ["Portuguese", "English"], skills: [], provider: false },
  { id: "demo-kite", name: "Kite Logistics", headline: "Last-mile delivery for small shops", bio: "Deliveries for neighbourhood shops across the city.", cityId: "1701668", timezone: "Asia/Manila", languages: ["English", "Filipino"], skills: [], provider: false },
  { id: "demo-atlas", name: "Atlas Tutors", headline: "Online tutoring cooperative", bio: "Tutors working together to reach students abroad.", cityId: "360630", timezone: "Africa/Cairo", languages: ["Arabic", "English"], skills: [], provider: false },
];

type DemoProject = {
  id: string;
  client: string;
  title: string;
  description: string;
  category: ProjectCategory;
  budget: [number, number];
  skills: string[];
  daysAgo: number;
};

const CORE_PROJECTS: DemoProject[] = [
  { id: "0d5e7a10-0000-4000-8000-000000000001", client: "demo-northwind", title: "Redesign our online shop's product pages", description: "Our product pages are cluttered and convert poorly on phones. We need a cleaner layout with clear photos, roast notes and a faster checkout button.\n\nDeliverables: Figma designs for product, cart and checkout pages, plus a short handover call.", category: "design", budget: [90000, 160000], skills: ["Figma", "UI design", "E-commerce"], daysAgo: 1 },
  { id: "0d5e7a10-0000-4000-8000-000000000002", client: "demo-solara", title: "Fix booking bugs in our Next.js app", description: "Patients sometimes see a blank screen after choosing a time slot on mobile Safari. Reproduce it, fix it, and add tests so it stays fixed.\n\nDone when the booking flow passes on iOS Safari and Chrome with automated tests.", category: "development", budget: [60000, 60000], skills: ["Next.js", "TypeScript", "Playwright"], daysAgo: 2 },
  { id: "0d5e7a10-0000-4000-8000-000000000003", client: "demo-paperboat", title: "Translate a picture book from Portuguese to English", description: "About 1,800 words of playful, rhyming text. We need a translation that keeps the rhythm, plus one round of revisions with our editor.", category: "translation", budget: [35000, 55000], skills: ["Portuguese", "Copywriting"], daysAgo: 3 },
  { id: "0d5e7a10-0000-4000-8000-000000000004", client: "demo-kite", title: "Android driver app: offline mode", description: "Drivers lose signal in parking garages and the app drops their delivery list. Add an offline cache and a sync queue so nothing is lost.\n\nDone when a driver can complete five deliveries offline and they sync on reconnect.", category: "development", budget: [180000, 260000], skills: ["Kotlin", "Android"], daysAgo: 4 },
  { id: "0d5e7a10-0000-4000-8000-000000000005", client: "demo-atlas", title: "Launch campaign for our spring tutoring programme", description: "Plan and run a four-week campaign across email and social to enrol 200 students. We have a small budget for ads and a mailing list of 3,000.", category: "marketing", budget: [120000, 200000], skills: ["Email", "Social", "Strategy"], daysAgo: 5 },
  { id: "0d5e7a10-0000-4000-8000-000000000006", client: "demo-solara", title: "Interview ten clinic managers about scheduling", description: "We want to understand how small clinics handle no-shows. Recruit and interview ten managers, then summarise patterns and recommendations.", category: "research", budget: [70000, 110000], skills: ["User interviews", "Research"], daysAgo: 6 },
  { id: "0d5e7a10-0000-4000-8000-000000000007", client: "demo-northwind", title: "Monthly newsletter, written and edited", description: "A friendly 600-word newsletter each month about new roasts and brewing tips, written from notes we send you.", category: "writing", budget: [20000, 30000], skills: ["Newsletter", "Copywriting"], daysAgo: 7 },
  { id: "0d5e7a10-0000-4000-8000-000000000008", client: "demo-kite", title: "Brand refresh and one-page website", description: "We outgrew our logo. Looking for a simple identity and a one-page Webflow site that explains what we do and takes sign-ups.", category: "design", budget: [80000, 140000], skills: ["Branding", "Webflow"], daysAgo: 8 },
];

const PEOPLE: DemoPerson[] = [...CORE_PEOPLE, ...WORLD_PEOPLE];
const PROJECTS: DemoProject[] = [...CORE_PROJECTS, ...WORLD_PROJECTS];

const DAY = 86_400_000;

/** Inserts any missing sample people and projects. Safe to call on every start. */
export async function ensureDemoData(db: Db): Promise<void> {
  // Inserts are idempotent, so new samples are added to an existing database too.
  const present = await db.select({ id: projects.id }).from(projects).where(eq(projects.isDemo, true));
  if (present.length >= PROJECTS.length) return;

  await db.transaction(async (tx) => {
    for (const person of PEOPLE) {
      const city = findCity(person.cityId);
      if (!city) throw new Error(`demo city missing: ${person.cityId}`);
      await tx
        .insert(schema.user)
        .values({ id: person.id, name: person.name, email: `${person.id}@demo.stelink.invalid`, emailVerified: false })
        .onConflictDoNothing();
      await tx
        .insert(profiles)
        .values({
          userId: person.id,
          displayName: person.name,
          headline: person.headline,
          bio: person.bio,
          country: city.country,
          timezone: person.timezone,
          languages: person.languages,
          skills: person.skills,
          isClient: !person.provider,
          isProvider: person.provider,
          cityId: city.id,
          cityName: city.name,
          lat: city.lat,
          lng: city.lng,
          isDemo: true,
        })
        .onConflictDoNothing();
    }
    const now = Date.now();
    for (const sample of PROJECTS) {
      const client = PEOPLE.find((person) => person.id === sample.client);
      const city = findCity(client?.cityId);
      if (!city) throw new Error(`demo client missing: ${sample.client}`);
      const published = new Date(now - sample.daysAgo * DAY);
      await tx
        .insert(projects)
        .values({
          id: sample.id,
          clientId: sample.client,
          title: sample.title,
          description: sample.description,
          category: sample.category,
          budgetMinMinor: sample.budget[0],
          budgetMaxMinor: sample.budget[1],
          skills: sample.skills,
          locationName: city.name,
          lat: city.lat,
          lng: city.lng,
          isDemo: true,
          status: "published",
          publishedAt: published,
          createdAt: published,
          updatedAt: published,
        })
        .onConflictDoNothing();
    }
  });
}

function hash(value: string): number {
  let h = 2166136261;
  for (let i = 0; i < value.length; i++) h = Math.imul(h ^ value.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * When a demo guest publishes a sandbox project, the best-matching demo
 * providers reply with proposals so the guest can continue the journey alone.
 */
export async function respondToSandboxProject(db: Db, project: Project): Promise<Proposal[]> {
  if (!project.isSandbox || project.status !== "published") return [];
  const client = await getProfile(db, project.clientId);
  const matches = rankProviders(project, client, await listProviders(db, { demoOnly: true }), 3);
  const created: Proposal[] = [];
  for (const [index, match] of matches.entries()) {
    const seed = hash(`${project.id}:${match.provider.userId}`);
    const span = project.budgetMaxMinor - project.budgetMinMinor;
    // A price inside the budget, rounded to whole dollars.
    const amountMinor = Math.max(100, Math.round((project.budgetMinMinor + (span * (seed % 80)) / 100) / 100) * 100);
    const durationDays = 5 + (seed % 5) * 3 + index * 2;
    const reason = match.reasons[0] ? `${match.reasons[0]}. ` : "";
    const [row] = await db
      .insert(proposals)
      .values({
        projectId: project.id,
        providerId: match.provider.userId,
        amountMinor,
        durationDays,
        message: `Hi, I'm ${match.provider.displayName.split(" ")[0]}. ${reason}I can start this week and would deliver in about ${durationDays} days, with a check-in at the halfway point. (Demo provider: this reply was generated for the demo.)`,
      })
      .onConflictDoNothing()
      .returning();
    if (row) created.push(row);
  }
  return created;
}

/** Demo providers confirm an agreement right away so the guest can go on to pay. */
export async function autoConfirmForDemoProvider(db: Db, agreement: Agreement): Promise<Agreement> {
  const provider = await getProfile(db, agreement.providerId);
  if (!provider?.isDemo || agreement.status !== "awaiting_provider") return agreement;
  return confirmAgreement(db, agreement.providerId, agreement.id);
}

/** Demo clients propose a kickoff three days out at 10:00 UTC. */
export function demoKickoff(now = new Date()): Date {
  const day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 3, 10, 0));
  return day;
}

/**
 * Demo clients accept the proposal a visitor sends to a demo project, so the
 * visitor can see the provider side of an agreement. Demo clients never pay:
 * no software signs payments here.
 */
export async function autoAcceptForDemoClient(db: Db, proposal: Proposal): Promise<Agreement | null> {
  const [project] = await db
    .select()
    .from(projects)
    .where(and(eq(projects.id, proposal.projectId), eq(projects.isDemo, true)))
    .limit(1);
  if (!project || proposal.status !== "sent") return null;
  try {
    return await acceptProposal(db, project.clientId, proposal.id, { kickoffAt: demoKickoff() });
  } catch {
    // The demo project already has an agreement with someone else.
    return null;
  }
}
