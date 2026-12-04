"use server";

import {
  buildUsdcTrustline,
  checkSignedTransaction,
  createHorizon,
  getAccountSummary,
  isValidPublicKey,
  StellarPaymentError,
  submitSigned,
  type AccountSummary,
} from "@stelink/stellar";
import { revalidatePath } from "next/cache";
import { toPaymentView, type ActionResult, type PaymentView } from "@/lib/payment-view";
import { getDb } from "@/server/db";
import { isDomainError } from "@/server/domain/errors";
import { getLatestPayment, preparePayment, reconcilePayment, submitPayment } from "@/server/domain/payments";
import { completeWalletLink, startWalletLink } from "@/server/domain/wallets";
import { requireViewer } from "@/server/session";
import { getStellar } from "@/server/stellar";
import { marketCheck } from "@/server/domain/oracle";
import { getOracle } from "@/server/prices";

function fail(error: unknown): ActionResult<never> {
  if (isDomainError(error)) return { ok: false, message: error.message, problem: error.detail ?? error.code };
  if (error instanceof StellarPaymentError) return { ok: false, message: error.message, problem: error.problem };
  console.error("payment action failed", error);
  return { ok: false, message: "The Stellar testnet did not respond. Wait a moment and try again." };
}

/** Balances for a wallet, read from the network. */
export async function walletStatusAction(publicKey: string): Promise<ActionResult<AccountSummary>> {
  await requireViewer("/console");
  if (!isValidPublicKey(publicKey)) return { ok: false, message: "That is not a valid Stellar address." };
  try {
    return { ok: true, data: await getAccountSummary(createHorizon(), publicKey) };
  } catch (error) {
    return fail(error);
  }
}

export async function preparePaymentAction(agreementId: string, payerPublicKey: string): Promise<ActionResult<PaymentView>> {
  const viewer = await requireViewer("/console");
  try {
    const payment = await preparePayment(await getDb(), getStellar(), viewer.id, agreementId, payerPublicKey);
    // Information only: what the payment is worth at real market prices. It never changes the transaction.
    const market = await marketCheck(getOracle(), Number(payment.amount), payment.sendMax ? Number(payment.sendMax) : null).catch(() => null);
    return { ok: true, data: { ...toPaymentView(payment), market } };
  } catch (error) {
    return fail(error);
  }
}

export async function submitPaymentAction(
  paymentId: string,
  signedXdr: string,
  projectId: string,
): Promise<ActionResult<PaymentView>> {
  const viewer = await requireViewer("/console");
  if (typeof signedXdr !== "string" || signedXdr.length > 20_000) return { ok: false, message: "The signed transaction is not valid." };
  try {
    const payment = await submitPayment(await getDb(), getStellar(), viewer.id, paymentId, signedXdr);
    revalidatePath(`/console/projects/${projectId}`);
    return { ok: true, data: toPaymentView(payment) };
  } catch (error) {
    return fail(error);
  }
}

/** Re-reads the ledger for a payment that is still in flight. */
export async function refreshPaymentAction(agreementId: string, projectId: string): Promise<ActionResult<PaymentView | null>> {
  const viewer = await requireViewer("/console");
  try {
    const db = await getDb();
    const latest = await getLatestPayment(db, viewer.id, agreementId);
    if (!latest) return { ok: true, data: null };
    const payment = await reconcilePayment(db, getStellar(), latest.id);
    if (payment.state !== latest.state) revalidatePath(`/console/projects/${projectId}`);
    return { ok: true, data: toPaymentView(payment) };
  } catch (error) {
    return fail(error);
  }
}

export async function startWalletLinkAction(publicKey: string): Promise<ActionResult<{ xdr: string }>> {
  const viewer = await requireViewer("/console/profile");
  try {
    return { ok: true, data: await startWalletLink(await getDb(), viewer.id, publicKey) };
  } catch (error) {
    return fail(error);
  }
}

export async function completeWalletLinkAction(signedXdr: string): Promise<ActionResult<{ publicKey: string }>> {
  const viewer = await requireViewer("/console/profile");
  if (typeof signedXdr !== "string" || signedXdr.length > 20_000) return { ok: false, message: "The signed transaction is not valid." };
  try {
    const horizon = createHorizon();
    const publicKey = await completeWalletLink(await getDb(), viewer.id, signedXdr, async (key) => (await getAccountSummary(horizon, key)).exists);
    revalidatePath("/console", "layout");
    return { ok: true, data: { publicKey } };
  } catch (error) {
    return fail(error);
  }
}

/** Builds the transaction that lets a wallet hold USDC. The wallet's owner signs it. */
export async function prepareTrustlineAction(publicKey: string): Promise<ActionResult<{ xdr: string; hash: string }>> {
  await requireViewer("/console/profile");
  if (!isValidPublicKey(publicKey)) return { ok: false, message: "That is not a valid Stellar address." };
  try {
    return { ok: true, data: await buildUsdcTrustline(createHorizon(), publicKey) };
  } catch (error) {
    return fail(error);
  }
}

export async function submitTrustlineAction(
  publicKey: string,
  hash: string,
  signedXdr: string,
): Promise<ActionResult<AccountSummary>> {
  await requireViewer("/console/profile");
  if (!isValidPublicKey(publicKey) || typeof signedXdr !== "string" || signedXdr.length > 20_000) {
    return { ok: false, message: "The signed transaction is not valid." };
  }
  try {
    const check = checkSignedTransaction(signedXdr, hash, publicKey);
    if (!check.ok) return { ok: false, message: check.reason };
    // Only ever relay a single "allow USDC" operation, never an arbitrary transaction.
    const [operation] = check.tx.operations;
    if (check.tx.operations.length !== 1 || operation?.type !== "changeTrust") {
      return { ok: false, message: "That is not a USDC setup transaction." };
    }
    const horizon = createHorizon();
    const result = await submitSigned(horizon, check.tx);
    if (result.status === "rejected") return { ok: false, message: "The network rejected the transaction. Nothing changed." };
    return { ok: true, data: await getAccountSummary(horizon, publicKey) };
  } catch (error) {
    return fail(error);
  }
}
