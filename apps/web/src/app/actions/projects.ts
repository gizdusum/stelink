"use server";

import { fieldErrors, projectSchema } from "@stelink/shared";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { consoleHref } from "@/lib/format";
import { formValues, type FormState } from "@/lib/form";
import { getDb } from "@/server/db";
import { isDomainError } from "@/server/domain/errors";
import { closeProject, updateProject } from "@/server/domain/projects";
import { postProject, publishDraft } from "@/server/flows";
import { requireViewer, type Viewer } from "@/server/session";

function invalid(data: FormData, errors: Record<string, string>): FormState {
  return { errors, values: formValues(data), message: "Please fix the highlighted fields." };
}

export async function createProjectAction(_previous: FormState, data: FormData): Promise<FormState> {
  const viewer = await requireViewer("/console/projects/new");
  const parsed = projectSchema.safeParse(Object.fromEntries(data));
  if (!parsed.success) return invalid(data, fieldErrors(parsed.error));

  const publish = data.get("intent") === "publish";
  let projectId: string;
  try {
    const project = await postProject(await getDb(), viewer, parsed.data, publish);
    projectId = project.id;
  } catch (error) {
    if (isDomainError(error)) return { values: formValues(data), message: error.message };
    throw error;
  }
  revalidatePath("/console");
  redirect(publish ? `/console/projects/${projectId}` : consoleHref({ mode: "hire", p: projectId }));
}

export async function updateProjectAction(
  projectId: string,
  _previous: FormState,
  data: FormData,
): Promise<FormState> {
  const viewer = await requireViewer(`/console/projects/${projectId}/edit`);
  const parsed = projectSchema.safeParse(Object.fromEntries(data));
  if (!parsed.success) return invalid(data, fieldErrors(parsed.error));

  try {
    await updateProject(await getDb(), viewer.id, projectId, parsed.data);
  } catch (error) {
    if (isDomainError(error)) return { values: formValues(data), message: error.message };
    throw error;
  }
  revalidatePath("/console");
  revalidatePath(`/projects/${projectId}`);
  redirect(consoleHref({ mode: "hire", p: projectId }));
}

async function transition(
  data: FormData,
  run: (db: Awaited<ReturnType<typeof getDb>>, viewer: Viewer, projectId: string) => Promise<unknown>,
): Promise<never> {
  const viewer = await requireViewer("/console?mode=hire");
  const projectId = String(data.get("projectId") ?? "");
  let notice = "";
  try {
    await run(await getDb(), viewer, projectId);
  } catch (error) {
    if (!isDomainError(error)) throw error;
    notice = error.message;
  }
  revalidatePath("/console");
  revalidatePath(`/projects/${projectId}`);
  const href = consoleHref({ mode: "hire", p: projectId });
  redirect(notice ? `${href}&notice=${encodeURIComponent(notice)}` : href);
}

export async function publishProjectAction(data: FormData): Promise<void> {
  await transition(data, publishDraft);
}

export async function closeProjectAction(data: FormData): Promise<void> {
  await transition(data, (db, viewer, projectId) => closeProject(db, viewer.id, projectId));
}
