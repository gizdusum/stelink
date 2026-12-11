import { createHash, randomUUID } from "node:crypto";
import { schema, type DbHandle } from "@stelink/db";
import { createTestDb } from "@stelink/db/testing";
import { profileSchema, projectSchema, proposalSchema } from "@stelink/shared";
import { SmartAccountError, type TxOutcome, type UnsignedWalletCall } from "@stelink/stellar";
import { TESTNET } from "@stelink/stellar/config";
import { Keypair, TransactionBuilder } from "@stellar/stellar-sdk";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { acceptProposal, confirmAgreement, submitProposal } from "./deals";
import { preparePayment, reconcilePayment, submitPayment, type StellarGateway } from "./payments";
import { saveProfile } from "./profiles";
import { createProject } from "./projects";
import {
  completePasskeyLink,
  completeWalletLink,
  getVerifiedWallet,
  requireWallet,
  startPasskeyLink,
  startWalletLink,
  type PasskeyGateway,
} from "./wallets";

let handle: DbHandle;
const CLIENT = "pk-client";
const PROVIDER = "pk-provider";
const STRANGER = "pk-stranger";
const WALLET = "CDL6QZ5PEGCXNTTOQYESV6VOCOFDO6ZERFBKLAM7BFJWZ5FZ5G2MLLIL";
const OTHER_WALLET = "CCCFDNAKFAVP24UQ2XH4IM7OGQEWTNDXBWWDKLODRLB4H7JMWWVS7ARW";
const payee = Keypair.random();
const sponsorAccount = Keypair.random().publicKey();

/** A fake network for passkey checks: "signed:<nonce>" is a valid signature for the issued nonce. */
function fakePasskeys(options: { approved?: boolean } = {}): PasskeyGateway & { issued: number } {
  let nonce = 100;
  const gateway = {
    issued: 0,
    isApprovedWallet: async () => options.approved ?? true,
    async issueChallenge(contractId: string): Promise<UnsignedWalletCall> {
      gateway.issued++;
      nonce++;
      return { func: `zero-transfer:${contractId}`, entry: `entry:${nonce}`, nonce: String(nonce), latestLedger: 1000 };
    },
    verify: async (issued: UnsignedWalletCall, signed: string) => signed === `signed:${issued.nonce}`,
  };
  return gateway;
}

/** A fake network for sponsored payments. It settles what it "sent" on its own ledger. */
function fakeWalletNetwork(options: { balance?: string; deliverFrom?: string } = {}) {
  const ledger = new Map<string, TxOutcome>();
  const sent: string[] = [];
  const gateway: StellarGateway = {
    buildUsdcPayment: async () => {
      throw new Error("classic path must not be used for passkey wallets");
    },
    checkSigned: () => ({ ok: false, reason: "not used" }),
    submit: async () => ({ status: "rejected", codes: "not used" }),
    fetchOutcome: async (hash) => ledger.get(hash) ?? { found: false },
    wallets: {
      usdcBalance: async () => options.balance ?? "100.0000000",
      canReceiveUsdc: async () => true,
      async requestTransfer(wallet, to, amount) {
        return { func: `transfer:${wallet}:${to}:${amount}`, entry: "unsigned-entry", nonce: "77", latestLedger: 2000 };
      },
      async sponsor(issued, signedEntry, wallet) {
        if (signedEntry !== "signed:77") throw new SmartAccountError("The authorization is not signed.", 403);
        const [, from, to, amount] = issued.func.split(":");
        if (from !== wallet) throw new SmartAccountError("The authorization is for another wallet.", 403);
        // Every real sponsored transaction has its own hash (fresh nonce and sequence).
        const hash = createHash("sha256").update(issued.func + signedEntry + randomUUID()).digest("hex");
        return {
          hash,
          async send() {
            sent.push(hash);
            ledger.set(hash, {
              found: true,
              successful: true,
              ledger: 6184700,
              closedAt: new Date("2026-12-11T00:00:00Z"),
              memo: null,
              sourceAccount: sponsorAccount,
              transfers: [{ from: options.deliverFrom ?? from!, to: to!, assetCode: "USDC", assetIssuer: TESTNET.usdc.issuer, amount: amount! }],
            });
            return { status: "accepted", hash } as const;
          },
        };
      },
    },
  };
  return { gateway, sent };
}

async function expectError(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toMatchObject({ name: "DomainError", code });
}

async function linkClassic(userId: string, keypair: Keypair) {
  const { xdr } = await startWalletLink(handle.db, userId, keypair.publicKey());
  const tx = TransactionBuilder.fromXDR(xdr, TESTNET.passphrase);
  tx.sign(keypair);
  return completeWalletLink(handle.db, userId, tx.toXDR());
}

async function linkPasskey(userId: string, wallet = WALLET) {
  const passkeys = fakePasskeys();
  const { entry } = await startPasskeyLink(handle.db, userId, wallet, passkeys);
  return completePasskeyLink(handle.db, userId, `signed:${entry.split(":")[1]}`, passkeys);
}

async function deal() {
  const project = await createProject(
    handle.db,
    CLIENT,
    projectSchema.parse({
      title: "Passkey paid project",
      description: "A project paid from a passkey smart wallet in tests.",
      category: "design",
      budgetMin: "1",
      budgetMax: "10",
      deadline: "",
      skills: "Figma",
      remoteOk: "on",
    }),
    { publish: true },
  );
  const proposal = await submitProposal(
    handle.db,
    { id: PROVIDER, isGuest: false },
    project.id,
    proposalSchema.parse({ amount: "3.20", durationDays: "1", message: "Small fix, done the same day." }),
  );
  const agreement = await acceptProposal(handle.db, CLIENT, proposal.id);
  return confirmAgreement(handle.db, PROVIDER, agreement.id);
}

beforeAll(async () => {
  handle = await createTestDb();
  await handle.db.insert(schema.user).values([CLIENT, PROVIDER, STRANGER].map((id) => ({ id, name: id, email: `${id}@example.com` })));
  const base = { displayName: "Person", headline: "", bio: "", country: "TR", timezone: "Europe/Istanbul", languages: "English", skills: "Figma", cityId: "" };
  await saveProfile(handle.db, CLIENT, profileSchema.parse({ ...base, isClient: "on" }));
  await saveProfile(handle.db, PROVIDER, profileSchema.parse({ ...base, isProvider: "on" }));
  await linkClassic(PROVIDER, payee);
});
afterAll(() => handle.close());

describe("linking a passkey wallet", () => {
  it("refuses account addresses and wallets that are not approved smart accounts", async () => {
    await expectError(startPasskeyLink(handle.db, STRANGER, payee.publicKey(), fakePasskeys()), "INVALID_STATE");
    await expectError(startPasskeyLink(handle.db, STRANGER, WALLET, fakePasskeys({ approved: false })), "INVALID_STATE");
  });

  it("needs the passkey's signature over the issued challenge", async () => {
    const passkeys = fakePasskeys();
    await startPasskeyLink(handle.db, STRANGER, OTHER_WALLET, passkeys);
    await expectError(completePasskeyLink(handle.db, STRANGER, "signed:999", passkeys), "INVALID_STATE");
    expect(await getVerifiedWallet(handle.db, STRANGER)).toBeNull();
    await expectError(requireWallet(handle.db, STRANGER), "WALLET_REQUIRED");
  });

  it("expires an unsigned challenge", async () => {
    const passkeys = fakePasskeys();
    const { entry } = await startPasskeyLink(handle.db, STRANGER, OTHER_WALLET, passkeys);
    await handle.db.update(schema.walletLinks).set({ pendingExpiresAt: new Date(Date.now() - 1000) }).where(eq(schema.walletLinks.userId, STRANGER));
    await expectError(completePasskeyLink(handle.db, STRANGER, `signed:${entry.split(":")[1]}`, passkeys), "INVALID_STATE");
  });

  it("links the wallet once the passkey signs, and it then counts as the user's wallet", async () => {
    expect(await linkPasskey(CLIENT)).toBe(WALLET);
    expect(await getVerifiedWallet(handle.db, CLIENT)).toBe(WALLET);
    await expect(requireWallet(handle.db, CLIENT)).resolves.toBeUndefined();
  });
});

describe("paying from a passkey wallet", () => {
  it("issues one authorization for the exact transfer, with no fee for the payer", async () => {
    const agreement = await deal();
    const payment = await preparePayment(handle.db, fakeWalletNetwork().gateway, CLIENT, agreement.id, WALLET);
    expect(payment).toMatchObject({ mode: "sponsored", amount: "3.2000000", payerPublicKey: WALLET, payeePublicKey: payee.publicKey(), feeStroops: "0" });
    expect(JSON.parse(payment.unsignedXdr)).toMatchObject({ func: `transfer:${WALLET}:${payee.publicKey()}:3.2000000`, nonce: "77" });
    expect(payment.txHash.startsWith("pending-")).toBe(true);
  });

  it("only sponsors the wallet the payer has verified", async () => {
    const agreement = await deal();
    await expectError(preparePayment(handle.db, fakeWalletNetwork().gateway, CLIENT, agreement.id, OTHER_WALLET), "WALLET_REQUIRED");
  });

  it("stops before signing when the wallet lacks the USDC", async () => {
    const agreement = await deal();
    await expect(preparePayment(handle.db, fakeWalletNetwork({ balance: "1.0000000" }).gateway, CLIENT, agreement.id, WALLET)).rejects.toMatchObject({
      code: "PAYMENT_BLOCKED",
      detail: "INSUFFICIENT_FUNDS",
    });
  });

  it("refuses an unsigned or foreign authorization without sending anything", async () => {
    const agreement = await deal();
    const network = fakeWalletNetwork();
    const payment = await preparePayment(handle.db, network.gateway, CLIENT, agreement.id, WALLET);
    await expectError(submitPayment(handle.db, network.gateway, CLIENT, payment.id, "unsigned-entry"), "INVALID_STATE");
    await expectError(submitPayment(handle.db, network.gateway, PROVIDER, payment.id, "signed:77"), "NOT_FOUND");
    expect(network.sent).toHaveLength(0);
  });

  it("settles only when the ledger shows the wallet itself paying the provider", async () => {
    const agreement = await deal();
    const network = fakeWalletNetwork();
    const prepared = await preparePayment(handle.db, network.gateway, CLIENT, agreement.id, WALLET);
    const settled = await submitPayment(handle.db, network.gateway, CLIENT, prepared.id, "signed:77");
    expect(settled.state).toBe("confirmed");
    expect(settled.txHash).toMatch(/^[0-9a-f]{64}$/);
    expect(network.sent).toEqual([settled.txHash]);
    const [row] = await handle.db.select().from(schema.agreements).where(eq(schema.agreements.id, agreement.id));
    expect(row?.status).toBe("paid");
    // Calling again does not send twice.
    expect((await submitPayment(handle.db, network.gateway, CLIENT, prepared.id, "signed:77")).state).toBe("confirmed");
    expect(network.sent).toHaveLength(1);
  });

  it("fails a payment whose on-chain transfer came from someone else", async () => {
    const agreement = await deal();
    const network = fakeWalletNetwork({ deliverFrom: sponsorAccount });
    const prepared = await preparePayment(handle.db, network.gateway, CLIENT, agreement.id, WALLET);
    const result = await submitPayment(handle.db, network.gateway, CLIENT, prepared.id, "signed:77");
    expect(result.state).toBe("failed");
    expect((await reconcilePayment(handle.db, network.gateway, prepared.id)).state).toBe("failed");
  });
});

describe("classic wallets and passkey payees", () => {
  it("tells a classic payer to use a passkey wallet when the provider receives in one", async () => {
    await linkPasskey(PROVIDER, OTHER_WALLET);
    const agreement = await deal();
    const payer = Keypair.random();
    await expect(preparePayment(handle.db, fakeWalletNetwork().gateway, CLIENT, agreement.id, payer.publicKey())).rejects.toMatchObject({
      code: "PAYMENT_BLOCKED",
      detail: "PAYEE_IS_CONTRACT",
    });
  });
});
