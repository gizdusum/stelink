import { schema, type DbHandle } from "@stelink/db";
import { createTestDb } from "@stelink/db/testing";
import { profileSchema, projectSchema, proposalSchema } from "@stelink/shared";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { acceptProposal, confirmAgreement, declineProposal, getAgreementForViewer, listProposals, listProviderDeals, submitProposal } from "./deals";
import { autoAcceptForDemoClient, autoConfirmForDemoProvider, ensureDemoData, respondToSandboxProject } from "./demo";
import { saveProfile } from "./profiles";
import { closeProject, createProject, getProjectForViewer, listOpenProjects } from "./projects";

let handle: DbHandle;
const CLIENT = "client";
const ANNA = "anna";
const BORIS = "boris";
const GUEST = "guest";

const profile = (overrides: Record<string, unknown> = {}) =>
  profileSchema.parse({
    displayName: "Person",
    headline: "",
    bio: "",
    country: "TR",
    timezone: "Europe/Istanbul",
    languages: "English",
    skills: "Figma",
    cityId: "745044",
    isProvider: "on",
    ...overrides,
  });
const project = (overrides: Record<string, unknown> = {}) =>
  projectSchema.parse({
    title: "Marketing site redesign",
    description: "Redesign a five page marketing site with a responsive layout.",
    category: "design",
    budgetMin: "800",
    budgetMax: "1500",
    deadline: "",
    skills: "Figma, Webflow",
    remoteOk: "on",
    ...overrides,
  });
const offer = (amount = "1000") =>
  proposalSchema.parse({ amount, durationDays: "10", message: "I can deliver this in ten days with a mid-way review." });
const actor = (id: string, isGuest = false) => ({ id, isGuest });

async function expectError(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toMatchObject({ name: "DomainError", code });
}

beforeAll(async () => {
  handle = await createTestDb();
  await handle.db.insert(schema.user).values(
    [CLIENT, ANNA, BORIS, GUEST, "noprofile"].map((id) => ({ id, name: id, email: `${id}@example.com` })),
  );
  await saveProfile(handle.db, CLIENT, profile({ displayName: "Client Co", isProvider: undefined, isClient: "on" }));
  await saveProfile(handle.db, ANNA, profile({ displayName: "Anna" }));
  await saveProfile(handle.db, BORIS, profile({ displayName: "Boris" }));
  await saveProfile(handle.db, GUEST, profile({ displayName: "Demo guest", isClient: "on" }));
  await ensureDemoData(handle.db);
});
afterAll(() => handle.close());

describe("proposals and agreements", () => {
  it("copies the client's city onto the project", async () => {
    const created = await createProject(handle.db, CLIENT, project(), { publish: true });
    expect(created).toMatchObject({ locationName: "Istanbul", lat: 41.014, lng: 28.95, isSandbox: false });
  });

  it("runs the whole negotiation with the right people seeing the right things", async () => {
    const posted = await createProject(handle.db, CLIENT, project({ title: "Negotiated project" }), { publish: true });

    await expectError(submitProposal(handle.db, actor(CLIENT), posted.id, offer()), "FORBIDDEN");
    await expectError(submitProposal(handle.db, actor("noprofile"), posted.id, offer()), "PROFILE_REQUIRED");
    await expectError(submitProposal(handle.db, actor(GUEST, true), posted.id, offer()), "FORBIDDEN");

    const first = await submitProposal(handle.db, actor(ANNA), posted.id, offer("1200"));
    const revised = await submitProposal(handle.db, actor(ANNA), posted.id, offer("1100"));
    expect(revised.id).toBe(first.id);
    expect(revised.amountMinor).toBe(110000);
    const other = await submitProposal(handle.db, actor(BORIS), posted.id, offer("900"));

    expect((await listProposals(handle.db, CLIENT, posted.id)).map((row) => row.providerName).sort()).toEqual(["Anna", "Boris"]);
    expect((await listProposals(handle.db, ANNA, posted.id)).map((row) => row.providerName)).toEqual(["Anna"]);

    // Only the owner can decide.
    await expectError(acceptProposal(handle.db, ANNA, first.id), "NOT_FOUND");
    await expectError(declineProposal(handle.db, BORIS, first.id), "NOT_FOUND");

    const agreement = await acceptProposal(handle.db, CLIENT, first.id);
    expect(agreement).toMatchObject({
      clientId: CLIENT,
      providerId: ANNA,
      amountMinor: 110000,
      status: "awaiting_provider",
      version: 1,
      network: "testnet",
      assetCode: "USDC",
    });
    expect(agreement.clientAcceptedAt).toBeInstanceOf(Date);
    expect(agreement.providerAcceptedAt).toBeNull();

    // The losing proposal is declined and a second agreement is impossible.
    const [declined] = await handle.db.select().from(schema.proposals).where(eq(schema.proposals.id, other.id));
    expect(declined?.status).toBe("declined");
    await expectError(acceptProposal(handle.db, CLIENT, other.id), "INVALID_STATE");
    await expectError(submitProposal(handle.db, actor(BORIS), posted.id, offer()), "INVALID_STATE");

    // Only the two parties can see the agreement; only the provider confirms it.
    expect(await getAgreementForViewer(handle.db, BORIS, posted.id)).toBeNull();
    expect((await getAgreementForViewer(handle.db, ANNA, posted.id))?.id).toBe(agreement.id);
    await expectError(confirmAgreement(handle.db, CLIENT, agreement.id), "FORBIDDEN");
    await expectError(confirmAgreement(handle.db, BORIS, agreement.id), "NOT_FOUND");
    const active = await confirmAgreement(handle.db, ANNA, agreement.id);
    expect(active.status).toBe("active");
    expect(active.providerAcceptedAt).toBeInstanceOf(Date);
    await expectError(confirmAgreement(handle.db, ANNA, agreement.id), "INVALID_STATE");

    expect((await listProviderDeals(handle.db, ANNA)).map((deal) => deal.projectTitle)).toEqual(["Negotiated project"]);
  });

  it("refuses proposals on closed or private projects", async () => {
    const draft = await createProject(handle.db, CLIENT, project(), { publish: false });
    await expectError(submitProposal(handle.db, actor(ANNA), draft.id, offer()), "NOT_FOUND");
    const closed = await createProject(handle.db, CLIENT, project(), { publish: true });
    await closeProject(handle.db, CLIENT, closed.id);
    await expectError(submitProposal(handle.db, actor(ANNA), closed.id, offer()), "INVALID_STATE");
  });
});

describe("demo sandbox", () => {
  it("seeds demo people and projects once", async () => {
    await ensureDemoData(handle.db);
    const demoProjects = (await listOpenProjects(handle.db)).filter((row) => row.isDemo);
    expect(demoProjects).toHaveLength(52);
    await ensureDemoData(handle.db);
    expect((await listOpenProjects(handle.db)).filter((row) => row.isDemo)).toHaveLength(52);
    expect(demoProjects.every((row) => row.lat !== null && row.locationName)).toBe(true);
  });

  it("keeps a guest's project private and answers it with matched demo proposals", async () => {
    const sandbox = await createProject(handle.db, GUEST, project({ title: "Guest sandbox brief" }), { publish: true, sandbox: true });
    expect(sandbox.isSandbox).toBe(true);
    expect((await listOpenProjects(handle.db, {}, ANNA)).some((row) => row.id === sandbox.id)).toBe(false);
    expect((await listOpenProjects(handle.db, {}, null)).some((row) => row.id === sandbox.id)).toBe(false);
    expect((await listOpenProjects(handle.db, {}, GUEST)).some((row) => row.id === sandbox.id)).toBe(true);
    expect(await getProjectForViewer(handle.db, ANNA, sandbox.id)).toBeNull();
    await expectError(submitProposal(handle.db, actor(ANNA), sandbox.id, offer()), "NOT_FOUND");

    const replies = await respondToSandboxProject(handle.db, sandbox);
    expect(replies.length).toBeGreaterThanOrEqual(2);
    for (const reply of replies) {
      expect(reply.amountMinor).toBeGreaterThanOrEqual(sandbox.budgetMinMinor);
      expect(reply.amountMinor).toBeLessThanOrEqual(sandbox.budgetMaxMinor);
      expect(reply.amountMinor % 100).toBe(0);
    }
    const listed = await listProposals(handle.db, GUEST, sandbox.id);
    expect(listed.every((row) => row.providerIsDemo)).toBe(true);
    // Calling it again does not duplicate replies.
    expect(await respondToSandboxProject(handle.db, sandbox)).toEqual([]);

    const agreement = await acceptProposal(handle.db, GUEST, replies[0]!.id);
    const active = await autoConfirmForDemoProvider(handle.db, agreement);
    expect(active.status).toBe("active");
  });

  it("does not auto-confirm for real providers", async () => {
    const posted = await createProject(handle.db, CLIENT, project(), { publish: true });
    const proposal = await submitProposal(handle.db, actor(ANNA), posted.id, offer());
    const agreement = await acceptProposal(handle.db, CLIENT, proposal.id);
    expect((await autoConfirmForDemoProvider(handle.db, agreement)).status).toBe("awaiting_provider");
    expect(await autoAcceptForDemoClient(handle.db, proposal)).toBeNull();
  });

  it("lets a guest propose on a demo project and get accepted by the demo client", async () => {
    const [demoProject] = (await listOpenProjects(handle.db)).filter((row) => row.isDemo);
    const proposal = await submitProposal(handle.db, actor(GUEST, true), demoProject!.id, offer("950"));
    const agreement = await autoAcceptForDemoClient(handle.db, proposal);
    expect(agreement).toMatchObject({ providerId: GUEST, status: "awaiting_provider", amountMinor: 95000 });
    expect((await confirmAgreement(handle.db, GUEST, agreement!.id)).status).toBe("active");
  });

  it("finds work near a chosen city", async () => {
    const nearLagos = await listOpenProjects(handle.db, { city: "2332459" });
    expect(nearLagos.length).toBeGreaterThan(0);
    expect(nearLagos.every((row) => ["Lagos", "Accra"].includes(row.locationName ?? ""))).toBe(true);
    const nearToronto = await listOpenProjects(handle.db, { city: "6167865" });
    // Nearest first, and nothing from another continent.
    expect(nearToronto[0]?.locationName).toBe("Toronto");
    expect(nearToronto.some((row) => row.locationName === "Istanbul")).toBe(false);
  });
});
