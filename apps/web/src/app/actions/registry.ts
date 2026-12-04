"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/lib/payment-view";
import { getDb } from "@/server/db";
import { isDomainError } from "@/server/domain/errors";
import { checkAgreementRecord, recordAgreementFor, type RecordCheck } from "@/server/domain/registry";
import { allow } from "@/server/rate-limit";
import { getRegistry } from "@/server/registry";
import { requireViewer } from "@/server/session";

/** Retries writing the agreement's fingerprint to Stellar. Either party may ask. */
export async function recordAgreementAction(agreementId: string, projectId: string): Promise<ActionResult<{ recorded: boolean; error: string | null }>> {
  const viewer = await requireViewer("/console");
  if (!allow(`record:${viewer.id}`, 10, 60_000)) return { ok: false, message: "Wait a minute before trying again." };
  try {
    const row = await recordAgreementFor(await getDb(), getRegistry(), viewer.id, String(agreementId));
    revalidatePath(`/console/projects/${projectId}`);
    return { ok: true, data: { recorded: Boolean(row.registryTxHash), error: row.registryError } };
  } catch (error) {
    if (isDomainError(error)) return { ok: false, message: error.message };
    console.error("record agreement failed", error);
    return { ok: false, message: "Could not reach Stellar just now. Try again." };
  }
}

/** Reads the record back from the ledger and compares it with the terms. */
export async function checkAgreementRecordAction(agreementId: string): Promise<ActionResult<RecordCheck>> {
  const viewer = await requireViewer("/console");
  if (!allow(`verify:${viewer.id}`, 20, 60_000)) return { ok: false, message: "Wait a minute before checking again." };
  try {
    return { ok: true, data: await checkAgreementRecord(await getDb(), getRegistry(), viewer.id, String(agreementId)) };
  } catch (error) {
    if (isDomainError(error)) return { ok: false, message: error.message };
    console.error("check agreement record failed", error);
    return { ok: false, message: "Could not read the ledger just now. Try again." };
  }
}
