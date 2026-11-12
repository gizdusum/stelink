"use server";

import { fieldErrors, signInSchema, signUpSchema } from "@stelink/shared";
import { APIError } from "better-auth/api";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { formValues, type FormState } from "@/lib/form";
import { getAuth } from "@/server/auth";
import { safeNextPath } from "@/server/session";

export async function signUpAction(_previous: FormState, data: FormData): Promise<FormState> {
  const values = formValues(data);
  const parsed = signUpSchema.safeParse(Object.fromEntries(data));
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values };

  const auth = await getAuth();
  try {
    await auth.api.signUpEmail({ body: parsed.data, headers: await headers() });
  } catch (error) {
    if (error instanceof APIError) {
      const exists = String(error.body?.code ?? "").includes("USER_ALREADY_EXISTS");
      return {
        values,
        message: exists
          ? "An account with this email already exists. Try signing in instead."
          : "We could not create the account. Check the details and try again.",
      };
    }
    throw error;
  }
  redirect("/console/profile?welcome=1");
}

export async function signInAction(_previous: FormState, data: FormData): Promise<FormState> {
  const values = formValues(data);
  const parsed = signInSchema.safeParse(Object.fromEntries(data));
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values };

  const auth = await getAuth();
  try {
    await auth.api.signInEmail({ body: parsed.data, headers: await headers() });
  } catch (error) {
    if (error instanceof APIError) {
      const limited = error.statusCode === 429;
      return {
        values,
        message: limited
          ? "Too many attempts. Wait a minute and try again."
          : "Email or password is incorrect.",
      };
    }
    throw error;
  }
  redirect(safeNextPath(data.get("next")));
}

export async function signOutAction(): Promise<void> {
  const auth = await getAuth();
  await auth.api.signOut({ headers: await headers() });
  redirect("/");
}
