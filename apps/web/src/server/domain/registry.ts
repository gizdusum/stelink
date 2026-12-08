import { createHash } from "node:crypto";
import { agreements, type Agreement, type Db } from "@stelink/db";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { recordAudit } from "./audit";
import { DomainError, UUID } from "./errors";

// Every accepted agreement gets a fingerprint: a SHA-256 of its terms written
// out in a fixed text form. Stelink records that fingerprint in a Soroban
// contract (contracts/agreement-registry). Later anyone can rebuild the text,
// hash it and compare with the ledger, so the terms cannot quietly change.
// Recording moves no money and is never a payment.

export type RegistryGateway = {
  /** The account that writes records, or null when recording is not set up on this server. */
  recorder: string | null;
  contractId: string;
  write(agreementKeyHex: string, termsHashHex: string): Promise<{ txHash: string; ledger: number }>;
  read(recorder: string, agreementKeyHex: string): Promise<{ termsHash: string; recordedAt: Date; ledger: number } | null>;
};

const sha256 = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");
const money = (minor: number) => `${Math.floor(minor / 100)}.${String(minor % 100).padStart(2, "0")}`;

/** The registry key for an agreement: SHA-256 of a fixed prefix and its id. */
export function agreementKey(agreementId: string): string {
  return sha256(`stelink:agreement:${agreementId}`);
}

/**
 * The terms as plain text, one field per line. This is exactly what gets
 * hashed; it is shown to both parties so anyone can recompute the fingerprint.
 */
export function canonicalTerms(agreement: Agreement): string {
  if (!agreement.clientAcceptedAt || !agreement.providerAcceptedAt) {
    throw new DomainError("INVALID_STATE", "Both sides must accept before the terms can be fingerprinted.");
  }
  return [
    "stelink-agreement/v1",
    `agreement: ${agreement.id}`,
    `project: ${agreement.projectId}`,
    `version: ${agreement.version}`,
    `client: ${agreement.clientId}`,
    `provider: ${agreement.providerId}`,
    `amount: ${money(agreement.amountMinor)} ${agreement.assetCode}`,
    `asset_issuer: ${agreement.assetIssuer}`,
    `network: ${agreement.network}`,
    `duration_days: ${agreement.durationDays}`,
    // Only present when a kickoff was agreed, so older fingerprints still match.
    ...(agreement.kickoffAt ? [`kickoff_at: ${agreement.kickoffAt.toISOString()}`] : []),
    `scope_sha256: ${sha256(agreement.scope)}`,
    `client_accepted_at: ${agreement.clientAcceptedAt.toISOString()}`,
    `provider_accepted_at: ${agreement.providerAcceptedAt.toISOString()}`,
  ].join("\n");
}

export function termsFingerprint(agreement: Agreement): string {
  return sha256(canonicalTerms(agreement));
}

const ALREADY_RECORDED = /Error\(Contract, #1\)/;

/**
 * Records the agreement's fingerprint on Stellar if it has not been recorded
 * yet. Never throws for network trouble: the error is kept on the agreement so
 * the parties can retry, and the deal itself carries on.
 */
export async function recordAgreement(db: Db, gateway: RegistryGateway, agreementId: string): Promise<Agreement> {
  const [agreement] = await db.select().from(agreements).where(eq(agreements.id, agreementId)).limit(1);
  if (!agreement) throw new DomainError("NOT_FOUND", "Agreement not found.");
  if (agreement.registryTxHash) return agreement;
  if (agreement.status !== "active" && agreement.status !== "paid") return agreement;
  const termsHash = termsFingerprint(agreement);
  if (!gateway.recorder) {
    const [row] = await db.update(agreements).set({ termsHash, registryError: "not_configured" }).where(eq(agreements.id, agreement.id)).returning();
    return row ?? agreement;
  }
  const key = agreementKey(agreement.id);
  let outcome: { txHash: string; ledger: number } | null = null;
  let failure: string | null = null;
  try {
    outcome = await gateway.write(key, termsHash);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (ALREADY_RECORDED.test(message)) {
      // A previous attempt landed but its answer was lost. Trust the ledger only if it agrees.
      const onChain = await gateway.read(gateway.recorder, key).catch(() => null);
      if (onChain && onChain.termsHash === termsHash) outcome = { txHash: "recorded-earlier", ledger: onChain.ledger };
      else failure = "A different fingerprint is already recorded for this agreement.";
    } else {
      failure = message.slice(0, 300);
    }
  }
  const [row] = await db
    .update(agreements)
    .set(
      outcome
        ? {
            termsHash,
            registryContract: gateway.contractId,
            registryRecorder: gateway.recorder,
            registryTxHash: outcome.txHash,
            registryLedger: outcome.ledger,
            registryRecordedAt: new Date(),
            registryError: null,
          }
        : { termsHash, registryError: failure },
    )
    .where(eq(agreements.id, agreement.id))
    .returning();
  if (outcome) {
    await recordAudit(db, { actorId: null, action: "agreement.recorded", entityType: "agreement", entityId: agreement.id, metadata: { txHash: outcome.txHash } });
  }
  return row ?? agreement;
}

/** The same as recordAgreement, but only for one of the two parties (used by the retry button). */
export async function recordAgreementFor(db: Db, gateway: RegistryGateway, viewerId: string, agreementId: string): Promise<Agreement> {
  if (!UUID.test(agreementId)) throw new DomainError("NOT_FOUND", "Agreement not found.");
  const [agreement] = await db.select().from(agreements).where(eq(agreements.id, agreementId)).limit(1);
  if (!agreement || (agreement.clientId !== viewerId && agreement.providerId !== viewerId)) throw new DomainError("NOT_FOUND", "Agreement not found.");
  return recordAgreement(db, gateway, agreementId);
}

export type RecordCheck =
  | { state: "matches"; ledger: number; recordedAt: string; termsHash: string }
  | { state: "mismatch"; onChain: string; local: string }
  | { state: "missing" };

/** Reads the record back from the ledger and compares it with the terms Stelink holds now. */
export async function checkAgreementRecord(db: Db, gateway: RegistryGateway, viewerId: string, agreementId: string): Promise<RecordCheck> {
  if (!UUID.test(agreementId)) throw new DomainError("NOT_FOUND", "Agreement not found.");
  const [agreement] = await db.select().from(agreements).where(eq(agreements.id, agreementId)).limit(1);
  if (!agreement || (agreement.clientId !== viewerId && agreement.providerId !== viewerId)) throw new DomainError("NOT_FOUND", "Agreement not found.");
  if (!agreement.registryRecorder) return { state: "missing" };
  const onChain = await gateway.read(agreement.registryRecorder, agreementKey(agreement.id));
  if (!onChain) return { state: "missing" };
  const local = termsFingerprint(agreement);
  if (onChain.termsHash !== local) return { state: "mismatch", onChain: onChain.termsHash, local };
  return { state: "matches", ledger: onChain.ledger, recordedAt: onChain.recordedAt.toISOString(), termsHash: local };
}

export type PublicRecord = { termsHash: string; txHash: string; ledger: number | null; recordedAt: Date | null; contract: string | null };

/** Recorded fingerprints for the public ledger page: hashes and transactions only, nothing private. */
export async function listRecordedAgreements(db: Db, limit = 20): Promise<PublicRecord[]> {
  const rows = await db
    .select({
      termsHash: agreements.termsHash,
      txHash: agreements.registryTxHash,
      ledger: agreements.registryLedger,
      recordedAt: agreements.registryRecordedAt,
      contract: agreements.registryContract,
    })
    .from(agreements)
    .where(and(isNotNull(agreements.registryTxHash), isNotNull(agreements.termsHash)))
    .orderBy(desc(agreements.registryRecordedAt))
    .limit(limit);
  return rows.map((row) => ({ ...row, termsHash: row.termsHash ?? "", txHash: row.txHash ?? "" }));
}
