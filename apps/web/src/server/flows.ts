import "server-only";
import type { Agreement, Db, Project, Proposal } from "@stelink/db";
import type { ProjectInput, ProposalInput } from "@stelink/shared";
import { acceptProposal, submitProposal } from "./domain/deals";
import { autoAcceptForDemoClient, autoConfirmForDemoProvider, respondToSandboxProject } from "./domain/demo";
import { confirmAgreement } from "./domain/deals";
import { recordAgreement } from "./domain/registry";
import { createProject, publishProject } from "./domain/projects";
import { requireWallet } from "./domain/wallets";
import { getRegistry } from "./registry";
import type { Viewer } from "./session";

// Use-case level operations: a domain action plus the demo behaviour that
// follows it. Server actions call these rather than the domain directly.

export async function postProject(db: Db, viewer: Viewer, input: ProjectInput, publish: boolean): Promise<Project> {
  await requireWallet(db, viewer.id);
  const project = await createProject(db, viewer.id, input, { publish, sandbox: viewer.isGuest });
  await respondToSandboxProject(db, project);
  return project;
}

export async function publishDraft(db: Db, viewer: Viewer, projectId: string): Promise<Project> {
  await requireWallet(db, viewer.id);
  const project = await publishProject(db, viewer.id, projectId);
  await respondToSandboxProject(db, project);
  return project;
}

export async function acceptOffer(db: Db, viewer: Viewer, proposalId: string, kickoffAt: Date | null = null): Promise<Agreement> {
  await requireWallet(db, viewer.id);
  const agreement = await acceptProposal(db, viewer.id, proposalId, { kickoffAt });
  return recordWhenActive(db, await autoConfirmForDemoProvider(db, agreement));
}

export async function sendProposal(
  db: Db,
  viewer: Viewer,
  projectId: string,
  input: ProposalInput,
): Promise<{ proposal: Proposal; agreement: Agreement | null }> {
  await requireWallet(db, viewer.id);
  const proposal = await submitProposal(db, { id: viewer.id, isGuest: viewer.isGuest }, projectId, input);
  return { proposal, agreement: await autoAcceptForDemoClient(db, proposal) };
}

export async function confirmTerms(db: Db, viewer: Viewer, agreementId: string): Promise<Agreement> {
  await requireWallet(db, viewer.id);
  return recordWhenActive(db, await confirmAgreement(db, viewer.id, agreementId));
}

/** Once both sides have accepted, the terms' fingerprint goes on Stellar. Failures are kept for a retry. */
async function recordWhenActive(db: Db, agreement: Agreement): Promise<Agreement> {
  if (agreement.status !== "active") return agreement;
  return recordAgreement(db, getRegistry(), agreement.id);
}
