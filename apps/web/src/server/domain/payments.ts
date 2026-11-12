import { agreements, paymentEvents, payments, type Db, type Payment, type PaymentEvent } from "@stelink/db";
import {
  isValidPublicKey,
  minorToStellarAmount,
  outcomeMatches,
  StellarPaymentError,
  type BuildPaymentInput,
  type PreparedPayment,
  type SignedCheck,
  type SubmitResult,
  type TxOutcome,
} from "@stelink/stellar";
import { TESTNET } from "@stelink/stellar/config";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import type { Transaction } from "@stellar/stellar-sdk";
import { recordAudit } from "./audit";
import { DomainError, UUID } from "./errors";
import { getPayoutAddress } from "./wallets";

/** Everything the payment flow needs from the Stellar network. Tests swap in a fake. */
export type StellarGateway = {
  buildUsdcPayment(input: BuildPaymentInput): Promise<PreparedPayment>;
  checkSigned(signedXdr: string, expectedHash: string, signer: string): SignedCheck;
  submit(tx: Transaction): Promise<SubmitResult>;
  fetchOutcome(hash: string): Promise<TxOutcome>;
};

type State = Payment["state"];

/** Legal moves. Terminal states have no exits. */
const TRANSITIONS: Record<State, State[]> = {
  awaiting_wallet: ["submitted", "cancelled", "expired"],
  submitted: ["confirmed", "failed", "expired"],
  confirmed: [],
  failed: [],
  expired: [],
  cancelled: [],
};

/** After maxTime the network can no longer apply the transaction; allow for clock skew. */
const EXPIRY_GRACE_MS = 90_000;

async function transition(
  db: Db,
  payment: Payment,
  to: State,
  detail: string,
  extra: Partial<Pick<Payment, "failureReason" | "ledger" | "submittedAt" | "confirmedAt">> = {},
): Promise<Payment | null> {
  if (!TRANSITIONS[payment.state].includes(to)) {
    throw new Error(`illegal payment transition ${payment.state} -> ${to}`);
  }
  // Guarded by the current state, so two concurrent requests cannot both move it.
  const [row] = await db
    .update(payments)
    .set({ state: to, ...extra })
    .where(and(eq(payments.id, payment.id), eq(payments.state, payment.state)))
    .returning();
  if (!row) return null;
  await db.insert(paymentEvents).values({ paymentId: payment.id, fromState: payment.state, toState: to, detail });
  return row;
}

async function loadPayment(db: Db, paymentId: string): Promise<Payment> {
  if (!UUID.test(paymentId)) throw new DomainError("NOT_FOUND", "Payment not found.");
  const [row] = await db.select().from(payments).where(eq(payments.id, paymentId)).limit(1);
  if (!row) throw new DomainError("NOT_FOUND", "Payment not found.");
  return row;
}

/**
 * Prepares the payment for an accepted agreement and returns the unsigned
 * transaction. Nothing moves until the payer signs it in their own wallet.
 */
export async function preparePayment(
  db: Db,
  stellar: StellarGateway,
  actorId: string,
  agreementId: string,
  payerPublicKey: string,
): Promise<Payment> {
  if (!UUID.test(agreementId)) throw new DomainError("NOT_FOUND", "Agreement not found.");
  const [agreement] = await db.select().from(agreements).where(eq(agreements.id, agreementId)).limit(1);
  if (!agreement || (agreement.clientId !== actorId && agreement.providerId !== actorId)) {
    throw new DomainError("NOT_FOUND", "Agreement not found.");
  }
  if (agreement.clientId !== actorId) throw new DomainError("FORBIDDEN", "Only the client pays for this agreement.");
  if (agreement.status === "paid") throw new DomainError("INVALID_STATE", "This agreement is already paid.");
  if (agreement.status !== "active") {
    throw new DomainError("INVALID_STATE", "Both sides have to accept the agreement before it can be paid.");
  }
  if (!isValidPublicKey(payerPublicKey)) throw new DomainError("INVALID_STATE", "That is not a valid Stellar address.");
  // The asset is pinned by code, issuer and network when the agreement is made.
  if (
    agreement.network !== TESTNET.id ||
    agreement.assetCode !== TESTNET.usdc.code ||
    agreement.assetIssuer !== TESTNET.usdc.issuer
  ) {
    throw new DomainError("INVALID_STATE", "This agreement uses an asset or network that is not supported.");
  }
  const payee = await getPayoutAddress(db, agreement.providerId);
  if (!payee) {
    throw new DomainError("PAYMENT_BLOCKED", "The provider has not linked a wallet to receive payments yet.", "PAYEE_NO_WALLET");
  }

  const live = await db
    .select()
    .from(payments)
    .where(and(eq(payments.agreementId, agreementId), inArray(payments.state, ["awaiting_wallet", "submitted", "confirmed"])));
  for (const existing of live) {
    if (existing.state === "confirmed") throw new DomainError("INVALID_STATE", "This agreement is already paid.");
    if (existing.state === "submitted") {
      throw new DomainError("CONFLICT", "A payment is already on its way. Wait for it to confirm.");
    }
    // A prepared but unsigned attempt is replaced.
    await transition(db, existing, "cancelled", "replaced by a new attempt");
  }

  let prepared: PreparedPayment;
  try {
    prepared = await stellar.buildUsdcPayment({
      payer: payerPublicKey,
      payee,
      amount: minorToStellarAmount(agreement.amountMinor),
      memo: `STL-${agreement.id.slice(0, 8)}`,
    });
  } catch (error) {
    if (error instanceof StellarPaymentError) throw new DomainError("PAYMENT_BLOCKED", error.message, error.problem);
    throw error;
  }

  const [row] = await db
    .insert(payments)
    .values({
      agreementId,
      payerId: agreement.clientId,
      payeeId: agreement.providerId,
      payerPublicKey,
      payeePublicKey: payee,
      network: agreement.network,
      assetCode: agreement.assetCode,
      assetIssuer: agreement.assetIssuer,
      amount: prepared.amount,
      mode: prepared.mode,
      sendMax: prepared.sendMax,
      feeStroops: prepared.feeStroops,
      memo: prepared.memo,
      txHash: prepared.hash,
      unsignedXdr: prepared.xdr,
      expiresAt: prepared.expiresAt,
    })
    .returning();
  if (!row) throw new Error("payment insert returned no row");
  await db.insert(paymentEvents).values({ paymentId: row.id, toState: "awaiting_wallet", detail: `prepared (${prepared.mode})` });
  await recordAudit(db, { actorId, action: "payment.prepared", entityType: "payment", entityId: row.id });
  return row;
}

/**
 * Accepts the transaction the payer signed, checks it is exactly the one we
 * prepared, sends it, then confirms the result from the ledger. Safe to call
 * twice: a second call just reports the current state.
 */
export async function submitPayment(
  db: Db,
  stellar: StellarGateway,
  actorId: string,
  paymentId: string,
  signedXdr: string,
): Promise<Payment> {
  const payment = await loadPayment(db, paymentId);
  if (payment.payerId !== actorId) throw new DomainError("NOT_FOUND", "Payment not found.");
  if (payment.state !== "awaiting_wallet") return reconcilePayment(db, stellar, payment.id);
  if (payment.expiresAt.getTime() < Date.now()) {
    await transition(db, payment, "expired", "not signed in time");
    throw new DomainError("INVALID_STATE", "This payment request expired before it was signed. Start it again.");
  }

  const check = stellar.checkSigned(signedXdr, payment.txHash, payment.payerPublicKey);
  if (!check.ok) throw new DomainError("INVALID_STATE", check.reason);

  const submitted = await transition(db, payment, "submitted", "signed transaction accepted for submission", {
    submittedAt: new Date(),
  });
  // Someone else moved it first (double click, two tabs): do not send it again.
  if (!submitted) return reconcilePayment(db, stellar, payment.id);
  await recordAudit(db, { actorId, action: "payment.submitted", entityType: "payment", entityId: payment.id });

  const result = await stellar.submit(check.tx);
  if (result.status === "rejected") {
    const failed = await transition(db, submitted, "failed", `network rejected: ${result.codes}`, {
      failureReason: explainRejection(result.codes),
    });
    return failed ?? loadPayment(db, payment.id);
  }
  // "accepted" and "unknown" are both settled by what the ledger says.
  return reconcilePayment(db, stellar, payment.id);
}

/** Brings a payment's state in line with the network. The ledger is the only proof of settlement. */
export async function reconcilePayment(db: Db, stellar: StellarGateway, paymentId: string): Promise<Payment> {
  const payment = await loadPayment(db, paymentId);
  const pastExpiry = payment.expiresAt.getTime() + EXPIRY_GRACE_MS < Date.now();

  if (payment.state === "awaiting_wallet") {
    if (!pastExpiry) return payment;
    return (await transition(db, payment, "expired", "not signed in time")) ?? loadPayment(db, paymentId);
  }
  if (payment.state !== "submitted") return payment;

  const outcome = await stellar.fetchOutcome(payment.txHash);
  if (!outcome.found) {
    if (!pastExpiry) return payment;
    return (
      (await transition(db, payment, "expired", "never appeared on the ledger", {
        failureReason: "The network did not include this transaction before it expired. No funds moved.",
      })) ?? loadPayment(db, paymentId)
    );
  }
  if (!outcome.successful) {
    return (
      (await transition(db, payment, "failed", "transaction failed on the ledger", {
        failureReason: "The network processed this transaction but it failed. No USDC was delivered.",
        ledger: outcome.ledger,
      })) ?? loadPayment(db, paymentId)
    );
  }
  const expected = {
    payer: payment.payerPublicKey,
    payee: payment.payeePublicKey,
    amount: payment.amount,
    memo: payment.memo,
  };
  if (!outcomeMatches(outcome, expected)) {
    return (
      (await transition(db, payment, "failed", "ledger result does not match the agreement", {
        failureReason: "The transaction on the ledger does not match this agreement.",
        ledger: outcome.ledger,
      })) ?? loadPayment(db, paymentId)
    );
  }
  const confirmed = await transition(db, payment, "confirmed", `confirmed in ledger ${outcome.ledger}`, {
    ledger: outcome.ledger,
    confirmedAt: outcome.closedAt,
  });
  if (confirmed) {
    await db.update(agreements).set({ status: "paid" }).where(and(eq(agreements.id, payment.agreementId), eq(agreements.status, "active")));
    await recordAudit(db, { actorId: payment.payerId, action: "payment.confirmed", entityType: "payment", entityId: payment.id });
  }
  return confirmed ?? loadPayment(db, paymentId);
}

function explainRejection(codes: string): string {
  if (codes.includes("op_underfunded") || codes.includes("tx_insufficient_balance")) {
    return "The wallet did not have enough funds. Nothing was charged.";
  }
  if (codes.includes("op_over_sendmax") || codes.includes("op_too_few_offers")) {
    return "The exchange rate moved while you were signing. Nothing was charged; try again.";
  }
  if (codes.includes("tx_bad_seq")) return "The wallet made another transaction in the meantime. Nothing was charged; try again.";
  if (codes.includes("tx_too_late")) return "The payment request expired. Nothing was charged; try again.";
  if (codes.includes("op_no_trust")) return "The recipient cannot receive USDC yet. Nothing was charged.";
  return "The network rejected the transaction. Nothing was charged.";
}

/** The latest payment for an agreement, for either party. */
export async function getLatestPayment(db: Db, viewerId: string, agreementId: string): Promise<Payment | null> {
  if (!UUID.test(agreementId)) return null;
  const [row] = await db
    .select()
    .from(payments)
    .where(eq(payments.agreementId, agreementId))
    .orderBy(desc(payments.createdAt))
    .limit(1);
  if (!row || (row.payerId !== viewerId && row.payeeId !== viewerId)) return null;
  return row;
}

export async function listPaymentEvents(db: Db, paymentId: string): Promise<PaymentEvent[]> {
  return db.select().from(paymentEvents).where(eq(paymentEvents.paymentId, paymentId)).orderBy(asc(paymentEvents.createdAt));
}
