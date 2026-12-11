import { schema, type DbHandle } from "@stelink/db";
import { createTestDb } from "@stelink/db/testing";
import { profileSchema, projectSchema, proposalSchema } from "@stelink/shared";
import { checkSignedTransaction, type PreparedPayment, type TxOutcome } from "@stelink/stellar";
import { TESTNET } from "@stelink/stellar/config";
import { Account, Asset, Keypair, Memo, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { acceptProposal, confirmAgreement, submitProposal } from "./deals";
import { getLatestPayment, listPaymentEvents, preparePayment, reconcilePayment, submitPayment, type StellarGateway } from "./payments";
import { saveProfile } from "./profiles";
import { createProject } from "./projects";
import { completeWalletLink, getPayoutAddress, getVerifiedWallet, requireWallet, startWalletLink } from "./wallets";

let handle: DbHandle;
const CLIENT = "client";
const PROVIDER = "provider";
const OUTSIDER = "outsider";
const payer = Keypair.random();
const payee = Keypair.random();
const usdc = new Asset(TESTNET.usdc.code, TESTNET.usdc.issuer);

function build(input: { payer: string; payee: string; amount: string; memo: string }, timeout = 300) {
  return new TransactionBuilder(new Account(input.payer, String(Math.floor(Math.random() * 1e9))), {
    fee: "1000",
    networkPassphrase: TESTNET.passphrase,
  })
    .addOperation(Operation.payment({ destination: input.payee, asset: usdc, amount: input.amount }))
    .addMemo(Memo.text(input.memo))
    .setTimeout(timeout)
    .build();
}

function memoText(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (value instanceof Uint8Array) return Buffer.from(value).toString("utf8");
  return null;
}

/** A stand-in network. It records what was submitted and answers from that. */
function fakeStellar(options: { submit?: "accepted" | "rejected" | "unknown"; deliver?: string | null; expired?: boolean } = {}) {
  const ledger = new Map<string, TxOutcome>();
  const calls = { submit: 0, build: 0 };
  const gateway: StellarGateway = {
    async buildUsdcPayment(input) {
      calls.build++;
      const tx = build(input);
      const prepared: PreparedPayment = {
        xdr: tx.toXDR(),
        hash: Buffer.from(tx.hash()).toString("hex"),
        mode: "direct",
        amount: input.amount,
        sendMax: null,
        quotedXlm: null,
        feeStroops: "1000",
        memo: input.memo,
        expiresAt: options.expired ? new Date(Date.now() - 10 * 60_000) : new Date(Date.now() + 5 * 60_000),
      };
      return prepared;
    },
    checkSigned: (xdr, hash, signer) => checkSignedTransaction(xdr, hash, signer),
    async submit(tx) {
      calls.submit++;
      const hash = Buffer.from(tx.hash()).toString("hex");
      if (options.submit === "rejected") return { status: "rejected", codes: '{"transaction":"tx_failed","operations":["op_underfunded"]}' };
      const op = tx.operations[0];
      if (op?.type === "payment" && options.deliver !== null) {
        ledger.set(hash, {
          found: true,
          successful: true,
          ledger: 4242,
          closedAt: new Date("2026-11-13T00:00:00Z"),
          memo: memoText(tx.memo.value),
          sourceAccount: tx.source,
          transfers: [{ from: null, to: op.destination, assetCode: "USDC", assetIssuer: TESTNET.usdc.issuer, amount: options.deliver ?? op.amount }],
        });
      }
      return options.submit === "unknown" ? { status: "unknown", detail: "504" } : { status: "accepted", hash };
    },
    fetchOutcome: async (hash) => ledger.get(hash) ?? { found: false },
  };
  return { gateway, calls, ledger };
}

function sign(xdr: string, keypair: Keypair = payer) {
  const tx = TransactionBuilder.fromXDR(xdr, TESTNET.passphrase);
  tx.sign(keypair);
  return tx.toXDR();
}

async function expectError(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toMatchObject({ name: "DomainError", code });
}

async function linkWallet(userId: string, keypair: Keypair) {
  const { xdr } = await startWalletLink(handle.db, userId, keypair.publicKey());
  return completeWalletLink(handle.db, userId, sign(xdr, keypair));
}

/** A fresh project with an accepted proposal. `confirm` controls whether the provider has confirmed. */
async function deal(confirm = true) {
  const project = await createProject(
    handle.db,
    CLIENT,
    projectSchema.parse({
      title: "Paid project",
      description: "A project that goes all the way to payment in tests.",
      category: "design",
      budgetMin: "100",
      budgetMax: "500",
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
    proposalSchema.parse({ amount: "250.50", durationDays: "7", message: "I will deliver this within a week." }),
  );
  const agreement = await acceptProposal(handle.db, CLIENT, proposal.id);
  return confirm ? confirmAgreement(handle.db, PROVIDER, agreement.id) : agreement;
}

beforeAll(async () => {
  handle = await createTestDb();
  await handle.db.insert(schema.user).values([CLIENT, PROVIDER, OUTSIDER].map((id) => ({ id, name: id, email: `${id}@example.com` })));
  const base = { displayName: "Person", headline: "", bio: "", country: "TR", timezone: "Europe/Istanbul", languages: "English", skills: "Figma", cityId: "" };
  await saveProfile(handle.db, CLIENT, profileSchema.parse({ ...base, isClient: "on" }));
  await saveProfile(handle.db, PROVIDER, profileSchema.parse({ ...base, isProvider: "on" }));
});
afterAll(() => handle.close());

describe("payout wallets", () => {
  it("blocks payment until the provider has a verified wallet", async () => {
    const agreement = await deal();
    expect(await getPayoutAddress(handle.db, PROVIDER)).toBeNull();
    await expect(preparePayment(handle.db, fakeStellar().gateway, CLIENT, agreement.id, payer.publicKey())).rejects.toMatchObject({
      code: "PAYMENT_BLOCKED",
      detail: "PAYEE_NO_WALLET",
    });
  });

  it("links a wallet only when its owner signs the challenge", async () => {
    const { xdr } = await startWalletLink(handle.db, PROVIDER, payee.publicKey());
    await expectError(completeWalletLink(handle.db, PROVIDER, sign(xdr, Keypair.random())), "INVALID_STATE");
    await expectError(completeWalletLink(handle.db, PROVIDER, xdr), "INVALID_STATE");
    expect(await getPayoutAddress(handle.db, PROVIDER)).toBeNull();
    expect(await completeWalletLink(handle.db, PROVIDER, sign(xdr, payee))).toBe(payee.publicKey());
    expect(await getPayoutAddress(handle.db, PROVIDER)).toBe(payee.publicKey());
    await expectError(startWalletLink(handle.db, PROVIDER, payee.secret()), "INVALID_STATE");
  });
});

describe("payments", () => {
  beforeAll(async () => {
    if (!(await getPayoutAddress(handle.db, PROVIDER))) await linkWallet(PROVIDER, payee);
  });

  it("only lets the client pay, and only once both sides accepted", async () => {
    const { gateway } = fakeStellar();
    const pending = await deal(false);
    await expectError(preparePayment(handle.db, gateway, CLIENT, pending.id, payer.publicKey()), "INVALID_STATE");
    const active = await deal();
    await expectError(preparePayment(handle.db, gateway, PROVIDER, active.id, payer.publicKey()), "FORBIDDEN");
    await expectError(preparePayment(handle.db, gateway, OUTSIDER, active.id, payer.publicKey()), "NOT_FOUND");
    await expectError(preparePayment(handle.db, gateway, CLIENT, active.id, "not-a-key"), "INVALID_STATE");
  });

  it("goes from prepared to confirmed and marks the agreement paid", async () => {
    const { gateway } = fakeStellar();
    const agreement = await deal();
    const prepared = await preparePayment(handle.db, gateway, CLIENT, agreement.id, payer.publicKey());
    expect(prepared).toMatchObject({
      state: "awaiting_wallet",
      amount: "250.5000000",
      payeePublicKey: payee.publicKey(),
      payerPublicKey: payer.publicKey(),
      assetIssuer: TESTNET.usdc.issuer,
      memo: `STL-${agreement.id.slice(0, 8)}`,
    });

    const confirmed = await submitPayment(handle.db, gateway, CLIENT, prepared.id, sign(prepared.unsignedXdr));
    expect(confirmed).toMatchObject({ state: "confirmed", ledger: 4242 });
    expect(confirmed.confirmedAt?.toISOString()).toBe("2026-11-13T00:00:00.000Z");

    const [after] = await handle.db.select().from(schema.agreements).where(eq(schema.agreements.id, agreement.id));
    expect(after?.status).toBe("paid");
    expect((await listPaymentEvents(handle.db, prepared.id)).map((event) => event.toState)).toEqual([
      "awaiting_wallet",
      "submitted",
      "confirmed",
    ]);
    // Both parties can see it; nobody else can.
    expect((await getLatestPayment(handle.db, PROVIDER, agreement.id))?.id).toBe(prepared.id);
    expect(await getLatestPayment(handle.db, OUTSIDER, agreement.id)).toBeNull();
    await expectError(preparePayment(handle.db, gateway, CLIENT, agreement.id, payer.publicKey()), "INVALID_STATE");
  });

  it("refuses a signed transaction that is not the one it prepared", async () => {
    const { gateway, calls } = fakeStellar();
    const agreement = await deal();
    const prepared = await preparePayment(handle.db, gateway, CLIENT, agreement.id, payer.publicKey());
    const attacker = Keypair.random();
    const swapped = build({ payer: payer.publicKey(), payee: attacker.publicKey(), amount: prepared.amount, memo: prepared.memo });
    swapped.sign(payer);

    await expectError(submitPayment(handle.db, gateway, CLIENT, prepared.id, swapped.toXDR()), "INVALID_STATE");
    await expectError(submitPayment(handle.db, gateway, CLIENT, prepared.id, sign(prepared.unsignedXdr, attacker)), "INVALID_STATE");
    await expectError(submitPayment(handle.db, gateway, CLIENT, prepared.id, prepared.unsignedXdr), "INVALID_STATE");
    await expectError(submitPayment(handle.db, gateway, OUTSIDER, prepared.id, sign(prepared.unsignedXdr)), "NOT_FOUND");
    expect(calls.submit).toBe(0);
    expect((await getLatestPayment(handle.db, CLIENT, agreement.id))?.state).toBe("awaiting_wallet");
  });

  it("sends a transaction to the network only once, however often it is submitted", async () => {
    const { gateway, calls } = fakeStellar();
    const agreement = await deal();
    const prepared = await preparePayment(handle.db, gateway, CLIENT, agreement.id, payer.publicKey());
    const signed = sign(prepared.unsignedXdr);
    const results = await Promise.all([
      submitPayment(handle.db, gateway, CLIENT, prepared.id, signed),
      submitPayment(handle.db, gateway, CLIENT, prepared.id, signed),
    ]);
    const again = await submitPayment(handle.db, gateway, CLIENT, prepared.id, signed);
    expect(calls.submit).toBe(1);
    expect(again.state).toBe("confirmed");
    expect(results.some((row) => row.state === "confirmed")).toBe(true);
  });

  it("records a network rejection as failed and allows a fresh attempt", async () => {
    const rejecting = fakeStellar({ submit: "rejected" });
    const agreement = await deal();
    const prepared = await preparePayment(handle.db, rejecting.gateway, CLIENT, agreement.id, payer.publicKey());
    const failed = await submitPayment(handle.db, rejecting.gateway, CLIENT, prepared.id, sign(prepared.unsignedXdr));
    expect(failed.state).toBe("failed");
    expect(failed.failureReason).toMatch(/enough funds/);

    const working = fakeStellar();
    const retry = await preparePayment(handle.db, working.gateway, CLIENT, agreement.id, payer.publicKey());
    expect(retry.id).not.toBe(prepared.id);
    expect((await submitPayment(handle.db, working.gateway, CLIENT, retry.id, sign(retry.unsignedXdr))).state).toBe("confirmed");
  });

  it("treats an unclear submit response as pending until the ledger answers", async () => {
    const { gateway, ledger } = fakeStellar({ submit: "unknown", deliver: null });
    const agreement = await deal();
    const prepared = await preparePayment(handle.db, gateway, CLIENT, agreement.id, payer.publicKey());
    const pending = await submitPayment(handle.db, gateway, CLIENT, prepared.id, sign(prepared.unsignedXdr));
    expect(pending.state).toBe("submitted");
    // A second payment cannot be started while one is in flight.
    await expectError(preparePayment(handle.db, gateway, CLIENT, agreement.id, payer.publicKey()), "CONFLICT");

    ledger.set(prepared.txHash, {
      found: true,
      successful: true,
      ledger: 77,
      closedAt: new Date(),
      memo: prepared.memo,
      sourceAccount: payer.publicKey(),
      transfers: [{ from: null, to: payee.publicKey(), assetCode: "USDC", assetIssuer: TESTNET.usdc.issuer, amount: prepared.amount }],
    });
    expect((await reconcilePayment(handle.db, gateway, prepared.id)).state).toBe("confirmed");
  });

  it("does not confirm when the ledger shows a different amount", async () => {
    const { gateway } = fakeStellar({ deliver: "1.0000000" });
    const agreement = await deal();
    const prepared = await preparePayment(handle.db, gateway, CLIENT, agreement.id, payer.publicKey());
    const result = await submitPayment(handle.db, gateway, CLIENT, prepared.id, sign(prepared.unsignedXdr));
    expect(result.state).toBe("failed");
    const [after] = await handle.db.select().from(schema.agreements).where(eq(schema.agreements.id, agreement.id));
    expect(after?.status).toBe("active");
  });

  it("expires a request that was not signed in time", async () => {
    const { gateway, calls } = fakeStellar({ expired: true });
    const agreement = await deal();
    const prepared = await preparePayment(handle.db, gateway, CLIENT, agreement.id, payer.publicKey());
    await expectError(submitPayment(handle.db, gateway, CLIENT, prepared.id, sign(prepared.unsignedXdr)), "INVALID_STATE");
    expect(calls.submit).toBe(0);
    expect((await getLatestPayment(handle.db, CLIENT, agreement.id))?.state).toBe("expired");
  });

  it("replaces an unsigned request when the client starts again", async () => {
    const { gateway } = fakeStellar();
    const agreement = await deal();
    const first = await preparePayment(handle.db, gateway, CLIENT, agreement.id, payer.publicKey());
    const second = await preparePayment(handle.db, gateway, CLIENT, agreement.id, Keypair.random().publicKey());
    const [old] = await handle.db.select().from(schema.payments).where(eq(schema.payments.id, first.id));
    expect(old?.state).toBe("cancelled");
    expect(second.state).toBe("awaiting_wallet");
    // The cancelled request can no longer be used.
    expect((await submitPayment(handle.db, gateway, CLIENT, first.id, sign(first.unsignedXdr))).state).toBe("cancelled");
  });
});

describe("wallet gate", () => {
  const stranger = Keypair.random();
  const GATED = "gated-user";

  it("locks actions until a wallet is verified, and refuses a wallet that has no funds", async () => {
    await handle.db.insert(schema.user).values({ id: GATED, name: "Gated", email: "gated@example.com" });
    await expect(requireWallet(handle.db, GATED)).rejects.toMatchObject({ code: "WALLET_REQUIRED" });

    // Signed correctly, but the account does not exist on the network yet.
    const first = await startWalletLink(handle.db, GATED, stranger.publicKey());
    await expect(completeWalletLink(handle.db, GATED, sign(first.xdr, stranger), async () => false)).rejects.toMatchObject({
      code: "WALLET_REQUIRED",
    });
    expect(await getVerifiedWallet(handle.db, GATED)).toBeNull();
    await expect(requireWallet(handle.db, GATED)).rejects.toMatchObject({ code: "WALLET_REQUIRED" });

    // After the faucet has created the account the same proof is accepted.
    const second = await startWalletLink(handle.db, GATED, stranger.publicKey());
    await completeWalletLink(handle.db, GATED, sign(second.xdr, stranger), async () => true);
    expect(await getVerifiedWallet(handle.db, GATED)).toBe(stranger.publicKey());
    await expect(requireWallet(handle.db, GATED)).resolves.toBeUndefined();
  });

  it("can be switched off for tests that cannot reach the network", async () => {
    await handle.db.insert(schema.user).values({ id: "ungated", name: "Ungated", email: "ungated@example.com" });
    process.env.STELINK_REQUIRE_WALLET = "0";
    try {
      await expect(requireWallet(handle.db, "ungated")).resolves.toBeUndefined();
    } finally {
      delete process.env.STELINK_REQUIRE_WALLET;
    }
  });
});
