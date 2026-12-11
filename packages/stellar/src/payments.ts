import {
  Account,
  Asset,
  Horizon,
  Keypair,
  Memo,
  NotFoundError,
  Operation,
  StrKey,
  Transaction,
  TransactionBuilder,
} from "@stellar/stellar-sdk";
import { addBasisPoints, amountToStroops, sameAmount } from "./amounts";
import { PATH_SLIPPAGE_BPS, TESTNET, TX_TIMEOUT_SECONDS, XLM_RESERVE_BUFFER, type StellarNetwork } from "./config";

export type AccountSummary =
  | { exists: false }
  | { exists: true; xlm: string; usdc: string | null; hasUsdcTrustline: boolean };

export type PaymentMode = "direct" | "path";

export type PreparedPayment = {
  xdr: string;
  hash: string;
  mode: PaymentMode;
  /** Exact USDC the recipient receives. */
  amount: string;
  /** For path payments: the most XLM the payer can be charged. */
  sendMax: string | null;
  /** Quoted XLM price before the slippage allowance. */
  quotedXlm: string | null;
  feeStroops: string;
  memo: string;
  expiresAt: Date;
};

export type PaymentProblem =
  | "PAYER_NOT_FUNDED"
  | "PAYEE_NOT_FOUND"
  | "PAYEE_NO_TRUSTLINE"
  | "INSUFFICIENT_FUNDS"
  | "NO_PATH"
  | "SAME_ACCOUNT";

export class StellarPaymentError extends Error {
  constructor(
    public readonly problem: PaymentProblem,
    message: string,
  ) {
    super(message);
    this.name = "StellarPaymentError";
  }
}

export type TxOutcome =
  | { found: false }
  | {
      found: true;
      successful: boolean;
      ledger: number;
      closedAt: Date;
      memo: string | null;
      sourceAccount: string;
      /** `from` is set for contract (Soroban) token transfers; classic payments come from the source account. */
      transfers: { from: string | null; to: string; assetCode: string; assetIssuer: string | null; amount: string }[];
    };

export function isValidPublicKey(value: string): boolean {
  return StrKey.isValidEd25519PublicKey(value);
}

export function usdcAsset(network: StellarNetwork = TESTNET): Asset {
  return new Asset(network.usdc.code, network.usdc.issuer);
}

export function createHorizon(network: StellarNetwork = TESTNET): Horizon.Server {
  return new Horizon.Server(network.horizonUrl);
}

function toHex(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("hex");
}

function isNotFound(error: unknown): boolean {
  if (error instanceof NotFoundError) return true;
  const status = (error as { response?: { status?: number } } | null)?.response?.status;
  return status === 404;
}

export async function getAccountSummary(
  horizon: Horizon.Server,
  publicKey: string,
  network: StellarNetwork = TESTNET,
): Promise<AccountSummary> {
  try {
    const account = await horizon.loadAccount(publicKey);
    let xlm = "0";
    let usdc: string | null = null;
    for (const balance of account.balances) {
      if (balance.asset_type === "native") xlm = balance.balance;
      else if (
        "asset_code" in balance &&
        balance.asset_code === network.usdc.code &&
        balance.asset_issuer === network.usdc.issuer
      ) {
        usdc = balance.balance;
      }
    }
    return { exists: true, xlm, usdc, hasUsdcTrustline: usdc !== null };
  } catch (error) {
    if (isNotFound(error)) return { exists: false };
    throw error;
  }
}

/** Cheapest amount of XLM that buys exactly `usdcAmount` on the network's DEX, or null. */
export async function quoteXlmForUsdc(
  horizon: Horizon.Server,
  usdcAmount: string,
  network: StellarNetwork = TESTNET,
): Promise<string | null> {
  const result = await horizon.strictReceivePaths([Asset.native()], usdcAsset(network), usdcAmount).call();
  let best: bigint | null = null;
  for (const record of result.records) {
    // Only direct XLM -> USDC conversions, so the built transaction needs no intermediate path.
    if (record.path.length > 0) continue;
    const stroops = amountToStroops(record.source_amount);
    if (best === null || stroops < best) best = stroops;
  }
  if (best === null) return null;
  const whole = best / 10_000_000n;
  return `${whole}.${(best % 10_000_000n).toString().padStart(7, "0")}`;
}

export type BuildPaymentInput = {
  payer: string;
  payee: string;
  /** USDC amount the payee must receive, as a Stellar decimal string. */
  amount: string;
  /** Short reference stored as the transaction memo (max 28 bytes). */
  memo: string;
  network?: StellarNetwork;
};

/**
 * Builds an unsigned USDC payment. If the payer holds enough USDC it is a
 * plain payment; otherwise it converts the payer's XLM on the DEX so the
 * payee still receives the exact USDC amount.
 */
export async function buildUsdcPayment(horizon: Horizon.Server, input: BuildPaymentInput): Promise<PreparedPayment> {
  const network = input.network ?? TESTNET;
  if (input.payer === input.payee) {
    throw new StellarPaymentError("SAME_ACCOUNT", "The paying and receiving accounts are the same.");
  }
  if (Buffer.byteLength(input.memo, "utf8") > 28) throw new RangeError("memo too long");
  amountToStroops(input.amount);

  const payee = await getAccountSummary(horizon, input.payee, network);
  if (!payee.exists) {
    throw new StellarPaymentError("PAYEE_NOT_FOUND", "The recipient's Stellar account does not exist on testnet.");
  }
  if (!payee.hasUsdcTrustline) {
    throw new StellarPaymentError("PAYEE_NO_TRUSTLINE", "The recipient has not enabled USDC on their account yet.");
  }

  let source: Horizon.AccountResponse;
  try {
    source = await horizon.loadAccount(input.payer);
  } catch (error) {
    if (isNotFound(error)) {
      throw new StellarPaymentError("PAYER_NOT_FUNDED", "This wallet has no testnet account yet. Fund it with Friendbot first.");
    }
    throw error;
  }
  const payer = await getAccountSummary(horizon, input.payer, network);
  if (!payer.exists) throw new StellarPaymentError("PAYER_NOT_FUNDED", "This wallet has no testnet account yet.");

  const asset = usdcAsset(network);
  const baseFee = await horizon.fetchBaseFee();
  const fee = String(Math.max(baseFee, 100) * 10);
  const builder = new TransactionBuilder(source, { fee, networkPassphrase: network.passphrase });

  let mode: PaymentMode;
  let sendMax: string | null = null;
  let quotedXlm: string | null = null;

  if (payer.usdc !== null && amountToStroops(payer.usdc) >= amountToStroops(input.amount)) {
    mode = "direct";
    builder.addOperation(Operation.payment({ destination: input.payee, asset, amount: input.amount }));
  } else {
    mode = "path";
    quotedXlm = await quoteXlmForUsdc(horizon, input.amount, network);
    if (quotedXlm === null) {
      throw new StellarPaymentError("NO_PATH", "The testnet exchange cannot convert XLM to this much USDC right now.");
    }
    sendMax = addBasisPoints(quotedXlm, PATH_SLIPPAGE_BPS);
    const needed = amountToStroops(sendMax) + amountToStroops(XLM_RESERVE_BUFFER);
    if (amountToStroops(payer.xlm) < needed) {
      throw new StellarPaymentError(
        "INSUFFICIENT_FUNDS",
        `This wallet needs about ${sendMax} test XLM to cover the payment. Top it up with Friendbot.`,
      );
    }
    builder.addOperation(
      Operation.pathPaymentStrictReceive({
        sendAsset: Asset.native(),
        sendMax,
        destination: input.payee,
        destAsset: asset,
        destAmount: input.amount,
        path: [],
      }),
    );
  }

  const tx = builder.addMemo(Memo.text(input.memo)).setTimeout(TX_TIMEOUT_SECONDS).build();
  return {
    xdr: tx.toXDR(),
    hash: toHex(tx.hash()),
    mode,
    amount: input.amount,
    sendMax,
    quotedXlm,
    feeStroops: fee,
    memo: input.memo,
    expiresAt: new Date(Number(tx.timeBounds?.maxTime ?? 0) * 1000),
  };
}

/** Builds a transaction that lets `publicKey` hold USDC. */
export async function buildUsdcTrustline(
  horizon: Horizon.Server,
  publicKey: string,
  network: StellarNetwork = TESTNET,
): Promise<{ xdr: string; hash: string }> {
  let source: Horizon.AccountResponse;
  try {
    source = await horizon.loadAccount(publicKey);
  } catch (error) {
    if (isNotFound(error)) {
      throw new StellarPaymentError("PAYER_NOT_FUNDED", "This wallet has no testnet account yet. Fund it with Friendbot first.");
    }
    throw error;
  }
  const fee = String(Math.max(await horizon.fetchBaseFee(), 100) * 10);
  const tx = new TransactionBuilder(source, { fee, networkPassphrase: network.passphrase })
    .addOperation(Operation.changeTrust({ asset: usdcAsset(network) }))
    .setTimeout(TX_TIMEOUT_SECONDS)
    .build();
  return { xdr: tx.toXDR(), hash: toHex(tx.hash()) };
}

/**
 * A transaction that is never submitted: signing it proves control of
 * `publicKey`. Sequence number 0 makes it invalid on the network by design.
 */
export function buildOwnershipChallenge(
  publicKey: string,
  nonce: string,
  network: StellarNetwork = TESTNET,
): { xdr: string; hash: string; expiresAt: Date } {
  const tx = new TransactionBuilder(new Account(publicKey, "-1"), { fee: "100", networkPassphrase: network.passphrase })
    .addOperation(Operation.manageData({ name: "stelink wallet link", value: nonce }))
    .setTimeout(TX_TIMEOUT_SECONDS)
    .build();
  return {
    xdr: tx.toXDR(),
    hash: toHex(tx.hash()),
    expiresAt: new Date(Number(tx.timeBounds?.maxTime ?? 0) * 1000),
  };
}

export type SignedCheck = { ok: true; tx: Transaction } | { ok: false; reason: string };

/**
 * Checks that `signedXdr` is exactly the transaction we prepared (same hash)
 * and carries a valid signature from `signer`. Never trust the client's XDR
 * without this.
 */
export function checkSignedTransaction(
  signedXdr: string,
  expectedHash: string,
  signer: string,
  network: StellarNetwork = TESTNET,
): SignedCheck {
  let tx: Transaction;
  try {
    const parsed = TransactionBuilder.fromXDR(signedXdr, network.passphrase);
    if (!(parsed instanceof Transaction)) return { ok: false, reason: "Fee-bump transactions are not accepted." };
    tx = parsed;
  } catch {
    return { ok: false, reason: "The signed transaction could not be read." };
  }
  const hash = tx.hash();
  if (toHex(hash) !== expectedHash) {
    return { ok: false, reason: "The signed transaction does not match the one that was prepared." };
  }
  const keypair = Keypair.fromPublicKey(signer);
  const signed = tx.signatures.some((signature) => {
    try {
      return keypair.verify(hash, signature.signature);
    } catch {
      return false;
    }
  });
  if (!signed) return { ok: false, reason: "The transaction is not signed by the expected wallet." };
  return { ok: true, tx };
}

export type SubmitResult =
  | { status: "accepted"; hash: string }
  | { status: "rejected"; codes: string }
  | { status: "unknown"; detail: string };

/** Sends a signed transaction. "accepted" still has to be confirmed by reading the ledger. */
export async function submitSigned(horizon: Horizon.Server, tx: Transaction): Promise<SubmitResult> {
  try {
    const response = await horizon.submitTransaction(tx);
    return { status: "accepted", hash: response.hash };
  } catch (error) {
    const response = (error as { response?: { status?: number; data?: { extras?: { result_codes?: unknown } } } }).response;
    const codes = response?.data?.extras?.result_codes;
    if (response?.status === 400 && codes) return { status: "rejected", codes: JSON.stringify(codes) };
    // Timeouts and gateway errors: the transaction may still be applied.
    return { status: "unknown", detail: String(response?.status ?? (error as Error).message).slice(0, 120) };
  }
}

/** Reads what a transaction actually did, from the network. */
export async function fetchOutcome(horizon: Horizon.Server, hash: string): Promise<TxOutcome> {
  let tx: Horizon.ServerApi.TransactionRecord;
  try {
    tx = await horizon.transactions().transaction(hash).call();
  } catch (error) {
    if (isNotFound(error)) return { found: false };
    throw error;
  }
  const operations = await horizon.operations().forTransaction(hash).limit(20).call();
  const transfers: Extract<TxOutcome, { found: true }>["transfers"] = [];
  for (const op of operations.records) {
    if (op.type === "payment" || op.type === "path_payment_strict_receive" || op.type === "path_payment_strict_send") {
      transfers.push({
        from: null,
        to: op.to,
        assetCode: op.asset_type === "native" ? "XLM" : (op.asset_code ?? ""),
        assetIssuer: op.asset_type === "native" ? null : (op.asset_issuer ?? null),
        amount: op.amount,
      });
    } else if (op.type === "invoke_host_function") {
      // Token transfers made by a contract call, such as a passkey wallet paying through the USDC contract.
      for (const change of op.asset_balance_changes ?? []) {
        if (change.type !== "transfer") continue;
        transfers.push({
          from: change.from,
          to: change.to,
          assetCode: change.asset_type === "native" ? "XLM" : (change.asset_code ?? ""),
          assetIssuer: change.asset_type === "native" ? null : (change.asset_issuer ?? null),
          amount: change.amount,
        });
      }
    }
  }
  return {
    found: true,
    successful: tx.successful,
    ledger: Number(tx.ledger_attr),
    closedAt: new Date(tx.created_at),
    memo: tx.memo ?? null,
    sourceAccount: tx.source_account,
    transfers,
  };
}

/**
 * True when the on-chain result is exactly the payment we expected. A
 * sponsored payment is sent by Stelink's fee account, so it is matched on the
 * token transfer's own `from` instead of the transaction source and memo.
 */
export function outcomeMatches(
  outcome: TxOutcome,
  expected: { payer: string; payee: string; amount: string; memo: string; sponsored?: boolean },
  network: StellarNetwork = TESTNET,
): boolean {
  if (!outcome.found || !outcome.successful) return false;
  if (!expected.sponsored && (outcome.sourceAccount !== expected.payer || outcome.memo !== expected.memo)) return false;
  return outcome.transfers.some(
    (transfer) =>
      (expected.sponsored ? transfer.from === expected.payer : transfer.from === null || transfer.from === expected.payer) &&
      transfer.to === expected.payee &&
      transfer.assetCode === network.usdc.code &&
      transfer.assetIssuer === network.usdc.issuer &&
      sameAmount(transfer.amount, expected.amount),
  );
}
