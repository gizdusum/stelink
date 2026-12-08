import { agreements, profiles, projects, proposals, type Agreement, type Db, type Project, type Proposal } from "@stelink/db";
import type { ProposalInput } from "@stelink/shared";
import { TESTNET } from "@stelink/stellar/config";
import { and, desc, eq, ne } from "drizzle-orm";
import { recordAudit } from "./audit";
import { DomainError, UUID } from "./errors";
import { getProfile } from "./profiles";

export type ProposalWithProvider = Proposal & {
  providerName: string;
  providerHeadline: string;
  providerCountry: string;
  providerCity: string | null;
  providerIsDemo: boolean;
};

async function loadProject(db: Db, projectId: string): Promise<Project> {
  if (!UUID.test(projectId)) throw new DomainError("NOT_FOUND", "Project not found.");
  const [row] = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
  if (!row) throw new DomainError("NOT_FOUND", "Project not found.");
  return row;
}

export async function getLiveAgreement(db: Db, projectId: string): Promise<Agreement | null> {
  const [row] = await db
    .select()
    .from(agreements)
    .where(and(eq(agreements.projectId, projectId), ne(agreements.status, "cancelled")))
    .limit(1);
  return row ?? null;
}

/**
 * A provider offers to do a project. Sending again replaces the earlier
 * offer as long as it has not been accepted.
 */
export async function submitProposal(
  db: Db,
  actor: { id: string; isGuest: boolean },
  projectId: string,
  input: ProposalInput,
): Promise<Proposal> {
  const project = await loadProject(db, projectId);
  // Private projects do not exist as far as other people are concerned.
  if (project.status === "draft" || project.isSandbox) throw new DomainError("NOT_FOUND", "Project not found.");
  if (project.clientId === actor.id) throw new DomainError("FORBIDDEN", "You cannot send a proposal to your own project.");
  if (project.status !== "published") throw new DomainError("INVALID_STATE", "This project is closed.");
  if (actor.isGuest && !project.isDemo) {
    throw new DomainError("FORBIDDEN", "Demo guests can send proposals to demo projects only. Create an account to reach real clients.");
  }
  if (!(await getProfile(db, actor.id))) {
    throw new DomainError("PROFILE_REQUIRED", "Complete your profile before sending a proposal.");
  }
  if (await getLiveAgreement(db, projectId)) {
    throw new DomainError("INVALID_STATE", "This project already has an agreement.");
  }

  const [existing] = await db
    .select()
    .from(proposals)
    .where(and(eq(proposals.projectId, projectId), eq(proposals.providerId, actor.id)))
    .limit(1);
  if (existing?.status === "accepted") throw new DomainError("INVALID_STATE", "Your proposal was already accepted.");

  const values = { message: input.message, amountMinor: input.amount, durationDays: input.durationDays };
  const [row] = existing
    ? await db
        .update(proposals)
        .set({ ...values, status: "sent", updatedAt: new Date() })
        .where(and(eq(proposals.id, existing.id), ne(proposals.status, "accepted")))
        .returning()
    : await db
        .insert(proposals)
        .values({ projectId, providerId: actor.id, ...values })
        .returning();
  if (!row) throw new DomainError("CONFLICT", "The proposal changed while you were sending it. Try again.");
  await recordAudit(db, { actorId: actor.id, action: "proposal.sent", entityType: "proposal", entityId: row.id });
  return row;
}

/** The owner sees every proposal; anyone else sees only their own. */
export async function listProposals(db: Db, viewerId: string, projectId: string): Promise<ProposalWithProvider[]> {
  const project = await loadProject(db, projectId);
  const scope =
    project.clientId === viewerId
      ? eq(proposals.projectId, projectId)
      : and(eq(proposals.projectId, projectId), eq(proposals.providerId, viewerId));
  const rows = await db
    .select({
      proposal: proposals,
      providerName: profiles.displayName,
      providerHeadline: profiles.headline,
      providerCountry: profiles.country,
      providerCity: profiles.cityName,
      providerIsDemo: profiles.isDemo,
    })
    .from(proposals)
    .innerJoin(profiles, eq(profiles.userId, proposals.providerId))
    .where(scope)
    .orderBy(desc(proposals.createdAt));
  return rows.map(({ proposal, ...provider }) => ({ ...proposal, ...provider }));
}

const KICKOFF_MIN_LEAD_MS = 15 * 60_000;
const KICKOFF_MAX_AHEAD_MS = 366 * 24 * 60 * 60_000;

/** A kickoff must be a real time, at least 15 minutes ahead and within a year. */
export function validateKickoff(kickoffAt: Date | null | undefined, now = new Date()): Date | null {
  if (kickoffAt == null) return null;
  if (Number.isNaN(kickoffAt.getTime())) throw new DomainError("INVALID_INPUT", "Choose a valid kickoff date and time.");
  const ahead = kickoffAt.getTime() - now.getTime();
  if (ahead < KICKOFF_MIN_LEAD_MS) throw new DomainError("INVALID_INPUT", "The kickoff must be at least 15 minutes from now.");
  if (ahead > KICKOFF_MAX_AHEAD_MS) throw new DomainError("INVALID_INPUT", "The kickoff must be within the next year.");
  return new Date(Math.floor(kickoffAt.getTime() / 60_000) * 60_000);
}

/**
 * The project owner accepts one proposal. That creates the agreement, with
 * the owner's acceptance and proposed kickoff recorded, and declines the
 * other proposals.
 */
export async function acceptProposal(
  db: Db,
  actorId: string,
  proposalId: string,
  options: { kickoffAt?: Date | null } = {},
): Promise<Agreement> {
  if (!UUID.test(proposalId)) throw new DomainError("NOT_FOUND", "Proposal not found.");
  const [proposal] = await db.select().from(proposals).where(eq(proposals.id, proposalId)).limit(1);
  if (!proposal) throw new DomainError("NOT_FOUND", "Proposal not found.");
  const project = await loadProject(db, proposal.projectId);
  if (project.clientId !== actorId) throw new DomainError("NOT_FOUND", "Proposal not found.");
  if (project.status !== "published") throw new DomainError("INVALID_STATE", "Publish the project before accepting a proposal.");
  if (proposal.status !== "sent") throw new DomainError("INVALID_STATE", "This proposal is no longer open.");
  if (await getLiveAgreement(db, project.id)) throw new DomainError("INVALID_STATE", "This project already has an agreement.");

  const now = new Date();
  const kickoffAt = validateKickoff(options.kickoffAt, now);
  const agreement = await db.transaction(async (tx) => {
    const [accepted] = await tx
      .update(proposals)
      .set({ status: "accepted", updatedAt: now })
      .where(and(eq(proposals.id, proposal.id), eq(proposals.status, "sent")))
      .returning();
    if (!accepted) throw new DomainError("CONFLICT", "This proposal changed while you were accepting it.");
    await tx
      .update(proposals)
      .set({ status: "declined", updatedAt: now })
      .where(and(eq(proposals.projectId, project.id), eq(proposals.status, "sent")));
    const [created] = await tx
      .insert(agreements)
      .values({
        projectId: project.id,
        proposalId: proposal.id,
        clientId: project.clientId,
        providerId: proposal.providerId,
        scope: `${project.title}\n\n${project.description}`,
        amountMinor: proposal.amountMinor,
        durationDays: proposal.durationDays,
        kickoffAt,
        network: TESTNET.id,
        assetCode: TESTNET.usdc.code,
        assetIssuer: TESTNET.usdc.issuer,
        clientAcceptedAt: now,
      })
      .returning();
    if (!created) throw new Error("agreement insert returned no row");
    return created;
  });
  await recordAudit(db, { actorId, action: "agreement.created", entityType: "agreement", entityId: agreement.id });
  return agreement;
}

export async function declineProposal(db: Db, actorId: string, proposalId: string): Promise<void> {
  if (!UUID.test(proposalId)) throw new DomainError("NOT_FOUND", "Proposal not found.");
  const [proposal] = await db.select().from(proposals).where(eq(proposals.id, proposalId)).limit(1);
  if (!proposal) throw new DomainError("NOT_FOUND", "Proposal not found.");
  const project = await loadProject(db, proposal.projectId);
  if (project.clientId !== actorId) throw new DomainError("NOT_FOUND", "Proposal not found.");
  const [row] = await db
    .update(proposals)
    .set({ status: "declined", updatedAt: new Date() })
    .where(and(eq(proposals.id, proposalId), eq(proposals.status, "sent")))
    .returning();
  if (!row) throw new DomainError("INVALID_STATE", "This proposal is no longer open.");
  await recordAudit(db, { actorId, action: "proposal.declined", entityType: "proposal", entityId: proposalId });
}

/** The provider confirms the exact terms the client accepted. Both sides are then bound to the same version. */
export async function confirmAgreement(db: Db, actorId: string, agreementId: string): Promise<Agreement> {
  if (!UUID.test(agreementId)) throw new DomainError("NOT_FOUND", "Agreement not found.");
  const [agreement] = await db.select().from(agreements).where(eq(agreements.id, agreementId)).limit(1);
  if (!agreement || (agreement.providerId !== actorId && agreement.clientId !== actorId)) {
    throw new DomainError("NOT_FOUND", "Agreement not found.");
  }
  if (agreement.providerId !== actorId) throw new DomainError("FORBIDDEN", "Only the provider can confirm this agreement.");
  const [row] = await db
    .update(agreements)
    .set({ status: "active", providerAcceptedAt: new Date() })
    .where(and(eq(agreements.id, agreementId), eq(agreements.status, "awaiting_provider")))
    .returning();
  if (!row) throw new DomainError("INVALID_STATE", "This agreement is not waiting for confirmation.");
  await recordAudit(db, { actorId, action: "agreement.confirmed", entityType: "agreement", entityId: row.id });
  return row;
}

/** The project's agreement, visible only to the two parties. */
export async function getAgreementForViewer(db: Db, viewerId: string, projectId: string): Promise<Agreement | null> {
  if (!UUID.test(projectId)) return null;
  const agreement = await getLiveAgreement(db, projectId);
  if (!agreement || (agreement.clientId !== viewerId && agreement.providerId !== viewerId)) return null;
  return agreement;
}

export type DealSummary = { agreement: Agreement; projectTitle: string; counterpartName: string };

/** Agreements where the viewer is the provider, newest first. */
export async function listProviderDeals(db: Db, viewerId: string): Promise<DealSummary[]> {
  const rows = await db
    .select({ agreement: agreements, projectTitle: projects.title, counterpartName: profiles.displayName })
    .from(agreements)
    .innerJoin(projects, eq(projects.id, agreements.projectId))
    .innerJoin(profiles, eq(profiles.userId, agreements.clientId))
    .where(and(eq(agreements.providerId, viewerId), ne(agreements.status, "cancelled")))
    .orderBy(desc(agreements.createdAt));
  return rows;
}
