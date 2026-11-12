import "server-only";
import type { Agreement, Db, Project, Proposal } from "@stelink/db";
import type { ProjectInput, ProposalInput } from "@stelink/shared";
import { acceptProposal, submitProposal } from "./domain/deals";
import { autoAcceptForDemoClient, autoConfirmForDemoProvider, respondToSandboxProject } from "./domain/demo";
import { createProject, publishProject } from "./domain/projects";
import type { Viewer } from "./session";

// Use-case level operations: a domain action plus the demo behaviour that
// follows it. Server actions call these rather than the domain directly.

export async function postProject(db: Db, viewer: Viewer, input: ProjectInput, publish: boolean): Promise<Project> {
  const project = await createProject(db, viewer.id, input, { publish, sandbox: viewer.isGuest });
  await respondToSandboxProject(db, project);
  return project;
}

export async function publishDraft(db: Db, viewer: Viewer, projectId: string): Promise<Project> {
  const project = await publishProject(db, viewer.id, projectId);
  await respondToSandboxProject(db, project);
  return project;
}

export async function acceptOffer(db: Db, viewer: Viewer, proposalId: string): Promise<Agreement> {
  const agreement = await acceptProposal(db, viewer.id, proposalId);
  return autoConfirmForDemoProvider(db, agreement);
}

export async function sendProposal(
  db: Db,
  viewer: Viewer,
  projectId: string,
  input: ProposalInput,
): Promise<{ proposal: Proposal; agreement: Agreement | null }> {
  const proposal = await submitProposal(db, { id: viewer.id, isGuest: viewer.isGuest }, projectId, input);
  return { proposal, agreement: await autoAcceptForDemoClient(db, proposal) };
}
