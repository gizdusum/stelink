"use server";

import { fieldErrors, profileSchema } from "@stelink/shared";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { formValues, type FormState } from "@/lib/form";
import { getDb } from "@/server/db";
import { getProfile, saveProfile } from "@/server/domain/profiles";
import { requireViewer } from "@/server/session";

export async function saveProfileAction(_previous: FormState, data: FormData): Promise<FormState> {
  const viewer = await requireViewer("/console/profile");
  const values = formValues(data);
  const parsed = profileSchema.safeParse(Object.fromEntries(data));
  if (!parsed.success) {
    return { errors: fieldErrors(parsed.error), values, message: "Please fix the highlighted fields." };
  }

  const db = await getDb();
  const isFirstSave = (await getProfile(db, viewer.id)) === null;
  await saveProfile(db, viewer.id, parsed.data);
  revalidatePath("/console", "layout");
  if (isFirstSave) redirect("/console?welcome=1");
  return { ok: true, message: "Profile saved.", values };
}
