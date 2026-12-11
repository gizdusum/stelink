import { randomBytes } from "node:crypto";
import { walletLinks, type Db } from "@stelink/db";
import { buildOwnershipChallenge, checkSignedTransaction, isContractId, isValidPublicKey, type UnsignedWalletCall } from "@stelink/stellar";
import { DEFAULT_DEMO_PAYEE, TESTNET } from "@stelink/stellar/config";
import { eq } from "drizzle-orm";
import { recordAudit } from "./audit";
import { DomainError } from "./errors";
import { getProfile } from "./profiles";

/** The testnet account that stands in for every demo provider's wallet. */
export function demoPayee(): string {
  const configured = process.env.STELINK_DEMO_PAYEE;
  return configured && isValidPublicKey(configured) ? configured : DEFAULT_DEMO_PAYEE;
}

/** Where a user receives payments: their verified wallet, or the shared demo account for demo personas. */
export async function getPayoutAddress(db: Db, userId: string): Promise<string | null> {
  const profile = await getProfile(db, userId);
  if (profile?.isDemo) return demoPayee();
  const [row] = await db.select().from(walletLinks).where(eq(walletLinks.userId, userId)).limit(1);
  return row?.verifiedAt && row.publicKey ? row.publicKey : null;
}

/**
 * Step 1 of linking a payout wallet: returns a transaction for the wallet to
 * sign. It can never be submitted; the signature only proves ownership.
 */
export async function startWalletLink(db: Db, actorId: string, publicKey: string): Promise<{ xdr: string }> {
  if (!isValidPublicKey(publicKey)) throw new DomainError("INVALID_STATE", "That is not a valid Stellar address.");
  const challenge = buildOwnershipChallenge(publicKey, randomBytes(24).toString("base64url"));
  const pending = {
    network: TESTNET.id,
    pendingPublicKey: publicKey,
    pendingHash: challenge.hash,
    pendingExpiresAt: challenge.expiresAt,
  };
  await db
    .insert(walletLinks)
    .values({ userId: actorId, ...pending })
    .onConflictDoUpdate({ target: walletLinks.userId, set: pending });
  return { xdr: challenge.xdr };
}

/** Whether acting on Stelink requires a verified, funded testnet wallet. On unless switched off for tests. */
export function walletGateOn(): boolean {
  return process.env.STELINK_REQUIRE_WALLET !== "0";
}

/** The wallet a user has proven they control, if any. */
export async function getVerifiedWallet(db: Db, userId: string): Promise<string | null> {
  const [row] = await db.select().from(walletLinks).where(eq(walletLinks.userId, userId)).limit(1);
  return row?.verifiedAt && row.publicKey ? row.publicKey : null;
}

/**
 * Posting, proposing and agreeing all need a wallet the person has proven is
 * theirs and that exists on the network, the same as it would on mainnet.
 */
export async function requireWallet(db: Db, userId: string): Promise<void> {
  if (!walletGateOn()) return;
  if (await getVerifiedWallet(db, userId)) return;
  throw new DomainError(
    "WALLET_REQUIRED",
    "Connect a Stellar testnet wallet first: use “Connect testnet wallet” at the top, get test XLM from the faucet and verify the wallet.",
  );
}

/**
 * Step 2: verify the signed challenge and save the address. `isFunded` asks
 * the network whether the account exists; an unfunded address cannot pay or
 * be paid, so it is not accepted.
 */
export async function completeWalletLink(
  db: Db,
  actorId: string,
  signedXdr: string,
  isFunded?: (publicKey: string) => Promise<boolean>,
): Promise<string> {
  const [row] = await db.select().from(walletLinks).where(eq(walletLinks.userId, actorId)).limit(1);
  if (!row?.pendingPublicKey || !row.pendingHash || !row.pendingExpiresAt) {
    throw new DomainError("INVALID_STATE", "Start linking the wallet again.");
  }
  if (row.pendingExpiresAt.getTime() < Date.now()) {
    throw new DomainError("INVALID_STATE", "That took too long. Start linking the wallet again.");
  }
  const check = checkSignedTransaction(signedXdr, row.pendingHash, row.pendingPublicKey);
  if (!check.ok) throw new DomainError("INVALID_STATE", check.reason);
  if (isFunded && !(await isFunded(row.pendingPublicKey))) {
    throw new DomainError("WALLET_REQUIRED", "This wallet has no test XLM yet. Get some from the faucet (Friendbot), then verify again.");
  }
  await db
    .update(walletLinks)
    .set({
      publicKey: row.pendingPublicKey,
      verifiedAt: new Date(),
      pendingPublicKey: null,
      pendingHash: null,
      pendingExpiresAt: null,
    })
    .where(eq(walletLinks.userId, actorId));
  await recordAudit(db, { actorId, action: "wallet.linked", entityType: "wallet", entityId: actorId });
  return row.pendingPublicKey;
}

// ---------- Passkey wallets ----------

/** What linking a passkey wallet needs from the network. Tests swap in a fake. */
export type PasskeyGateway = {
  /** The contract exists and runs the approved smart-account code. */
  isApprovedWallet(contractId: string): Promise<boolean>;
  /** An unsigned authorization the wallet's passkey must sign. */
  issueChallenge(contractId: string): Promise<UnsignedWalletCall>;
  /** Checks the signed entry is the issued one, then runs the wallet's own signature check in a simulation. */
  verify(issued: UnsignedWalletCall, signedEntry: string, contractId: string): Promise<boolean>;
};

const PASSKEY_CHALLENGE_MS = 10 * 60_000;

/**
 * Step 1 for a passkey wallet: an authorization for a zero transfer from the
 * wallet to itself. It is checked by simulation and never sent.
 */
export async function startPasskeyLink(db: Db, actorId: string, contractId: string, passkeys: PasskeyGateway): Promise<{ entry: string }> {
  if (!isContractId(contractId)) throw new DomainError("INVALID_STATE", "That is not a passkey wallet address.");
  if (!(await passkeys.isApprovedWallet(contractId))) {
    throw new DomainError("INVALID_STATE", "That wallet is not on the testnet yet, or it is not a Stelink passkey wallet.");
  }
  const issued = await passkeys.issueChallenge(contractId);
  const pending = {
    network: TESTNET.id,
    pendingPublicKey: contractId,
    // For passkey wallets the pending "hash" is the issued authorization, kept until it is signed.
    pendingHash: JSON.stringify(issued),
    pendingExpiresAt: new Date(Date.now() + PASSKEY_CHALLENGE_MS),
  };
  await db
    .insert(walletLinks)
    .values({ userId: actorId, ...pending })
    .onConflictDoUpdate({ target: walletLinks.userId, set: pending });
  return { entry: issued.entry };
}

/** Step 2: the passkey signed the authorization; the wallet's own check must accept it. */
export async function completePasskeyLink(db: Db, actorId: string, signedEntry: string, passkeys: PasskeyGateway): Promise<string> {
  const [row] = await db.select().from(walletLinks).where(eq(walletLinks.userId, actorId)).limit(1);
  const contractId = row?.pendingPublicKey;
  if (!row || !contractId || !isContractId(contractId) || !row.pendingHash || !row.pendingExpiresAt) {
    throw new DomainError("INVALID_STATE", "Start verifying the passkey wallet again.");
  }
  if (row.pendingExpiresAt.getTime() < Date.now()) {
    throw new DomainError("INVALID_STATE", "That took too long. Start verifying the passkey wallet again.");
  }
  let issued: UnsignedWalletCall;
  try {
    issued = JSON.parse(row.pendingHash) as UnsignedWalletCall;
  } catch {
    throw new DomainError("INVALID_STATE", "Start verifying the passkey wallet again.");
  }
  if (!(await passkeys.verify(issued, signedEntry, contractId))) {
    throw new DomainError("INVALID_STATE", "The passkey signature was not accepted by the wallet.");
  }
  await db
    .update(walletLinks)
    .set({ publicKey: contractId, verifiedAt: new Date(), pendingPublicKey: null, pendingHash: null, pendingExpiresAt: null })
    .where(eq(walletLinks.userId, actorId));
  await recordAudit(db, { actorId, action: "wallet.linked", entityType: "wallet", entityId: actorId, metadata: { kind: "passkey" } });
  return contractId;
}
