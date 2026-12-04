import type { Payment } from "@stelink/db";
import type { MarketCheck } from "@/server/domain/oracle";

/** What the browser needs to know about a payment. No internal ids beyond the payment's own. */
export type PaymentView = {
  id: string;
  state: Payment["state"];
  amount: string;
  assetCode: string;
  assetIssuer: string;
  payerPublicKey: string;
  payeePublicKey: string;
  mode: string;
  sendMax: string | null;
  feeStroops: string;
  memo: string;
  txHash: string;
  unsignedXdr: string;
  failureReason: string | null;
  ledger: number | null;
  expiresAt: string;
  confirmedAt: string | null;
  /** Real-market prices from the Reflector oracle, attached when a payment is prepared for review. */
  market?: MarketCheck | null;
};

export function toPaymentView(payment: Payment): PaymentView {
  return {
    id: payment.id,
    state: payment.state,
    amount: payment.amount,
    assetCode: payment.assetCode,
    assetIssuer: payment.assetIssuer,
    payerPublicKey: payment.payerPublicKey,
    payeePublicKey: payment.payeePublicKey,
    mode: payment.mode,
    sendMax: payment.sendMax,
    feeStroops: payment.feeStroops,
    memo: payment.memo,
    txHash: payment.txHash,
    unsignedXdr: payment.unsignedXdr,
    failureReason: payment.failureReason,
    ledger: payment.ledger,
    expiresAt: payment.expiresAt.toISOString(),
    confirmedAt: payment.confirmedAt?.toISOString() ?? null,
  };
}

export type ActionResult<T> = { ok: true; data: T } | { ok: false; message: string; problem?: string };
