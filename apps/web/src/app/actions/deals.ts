"use server";

import { fieldErrors, proposalSchema } from "@stelink/shared";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { formValues, type FormState } from "@/lib/form";
import { parseKickoff } from "@/lib/kickoff";
import { getDb } from "@/server/db";
import { declineProposal } from "@/server/domain/deals";
import { isDomainError } from "@/server/domain/errors";
import { acceptOffer, confirmTerms, sendProposal } from "@/server/flows";
import { requireViewer } from "@/server/session";

const workspace = (projectId: string) => `/console/projects/${projectId}`;

export async function submitProposalAction(projectId: string, _previous: FormState, data: FormData): Promise<FormState> {
  const viewer = await requireViewer(workspace(projectId));
  const parsed = proposalSchema.safeParse(Object.fromEntries(data));
  if (!parsed.success) {
    return { errors: fieldErrors(parsed.error), values: formValues(data), message: "Please fix the highlighted fields." };
  }
  try {
    await sendProposal(await getDb(), viewer, projectId, parsed.data);
  } catch (error) {
    if (isDomainError(error)) return { values: formValues(data), message: error.message };
    throw error;
  }
  revalidatePath(workspace(projectId));
  redirect(`${workspace(projectId)}?sent=1`);
}

/** Runs a one-button decision and returns to the workspace, carrying any expected error as a notice. */
async function decide(data: FormData, run: (projectId: string, id: string) => Promise<unknown>): Promise<never> {
  const projectId = String(data.get("projectId") ?? "");
  const id = String(data.get("id") ?? "");
  let notice = "";
  try {
    await run(projectId, id);
  } catch (error) {
    if (!isDomainError(error)) throw error;
    notice = error.message;
  }
  revalidatePath(workspace(projectId));
  redirect(notice ? `${workspace(projectId)}?notice=${encodeURIComponent(notice)}` : workspace(projectId));
}

export async function acceptProposalAction(data: FormData): Promise<void> {
  const viewer = await requireViewer("/console");
  const kickoffAt = parseKickoff(String(data.get("kickoff") ?? ""), String(data.get("kickoffOffset") ?? "0"));
  await decide(data, async (_projectId, id) => acceptOffer(await getDb(), viewer, id, kickoffAt));
}

export async function declineProposalAction(data: FormData): Promise<void> {
  const viewer = await requireViewer("/console");
  await decide(data, async (_projectId, id) => declineProposal(await getDb(), viewer.id, id));
}

export async function confirmAgreementAction(data: FormData): Promise<void> {
  const viewer = await requireViewer("/console");
  await decide(data, async (_projectId, id) => confirmTerms(await getDb(), viewer, id));
}
