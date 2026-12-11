import { Asset, Keypair, Memo, Operation, TransactionBuilder, Account } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { TESTNET } from "./config";
import { buildOwnershipChallenge, checkSignedTransaction, isValidPublicKey, outcomeMatches, type TxOutcome } from "./payments";

const payer = Keypair.random();
const payee = Keypair.random();

function payment(amount = "250.0000000", destination = payee.publicKey()) {
  return new TransactionBuilder(new Account(payer.publicKey(), "100"), {
    fee: "1000",
    networkPassphrase: TESTNET.passphrase,
  })
    .addOperation(
      Operation.payment({ destination, asset: new Asset(TESTNET.usdc.code, TESTNET.usdc.issuer), amount }),
    )
    .addMemo(Memo.text("STL-test"))
    .setTimeout(300)
    .build();
}

describe("checkSignedTransaction", () => {
  it("accepts the prepared transaction signed by the payer", () => {
    const tx = payment();
    const hash = Buffer.from(tx.hash()).toString("hex");
    tx.sign(payer);
    expect(checkSignedTransaction(tx.toXDR(), hash, payer.publicKey()).ok).toBe(true);
  });

  it("rejects an unsigned transaction or one signed by someone else", () => {
    const tx = payment();
    const hash = Buffer.from(tx.hash()).toString("hex");
    expect(checkSignedTransaction(tx.toXDR(), hash, payer.publicKey())).toMatchObject({ ok: false });
    tx.sign(Keypair.random());
    expect(checkSignedTransaction(tx.toXDR(), hash, payer.publicKey())).toMatchObject({ ok: false });
  });

  it("rejects a different transaction even when it is validly signed", () => {
    const prepared = payment("250.0000000");
    const swappedRecipient = payment("250.0000000", Keypair.random().publicKey());
    swappedRecipient.sign(payer);
    const changedAmount = payment("1.0000000");
    changedAmount.sign(payer);
    const hash = Buffer.from(prepared.hash()).toString("hex");
    expect(checkSignedTransaction(swappedRecipient.toXDR(), hash, payer.publicKey())).toMatchObject({ ok: false });
    expect(checkSignedTransaction(changedAmount.toXDR(), hash, payer.publicKey())).toMatchObject({ ok: false });
    expect(checkSignedTransaction("not xdr", hash, payer.publicKey())).toMatchObject({ ok: false });
  });
});

describe("ownership challenge", () => {
  it("is verifiable when signed and unusable on the network", () => {
    const challenge = buildOwnershipChallenge(payer.publicKey(), "nonce-123");
    const tx = TransactionBuilder.fromXDR(challenge.xdr, TESTNET.passphrase);
    expect("sequence" in tx && tx.sequence).toBe("0");
    tx.sign(payer);
    expect(checkSignedTransaction(tx.toXDR(), challenge.hash, payer.publicKey()).ok).toBe(true);
    expect(checkSignedTransaction(tx.toXDR(), challenge.hash, payee.publicKey()).ok).toBe(false);
  });
});

describe("outcomeMatches", () => {
  const expected = { payer: payer.publicKey(), payee: payee.publicKey(), amount: "250.0000000", memo: "STL-test" };
  const good: TxOutcome = {
    found: true,
    successful: true,
    ledger: 1,
    closedAt: new Date(),
    memo: "STL-test",
    sourceAccount: payer.publicKey(),
    transfers: [{ from: null, to: payee.publicKey(), assetCode: "USDC", assetIssuer: TESTNET.usdc.issuer, amount: "250.0000000" }],
  };

  it("accepts the exact payment", () => {
    expect(outcomeMatches(good, expected)).toBe(true);
  });

  it("rejects failures, wrong recipients, wrong amounts and look-alike assets", () => {
    expect(outcomeMatches({ found: false }, expected)).toBe(false);
    expect(outcomeMatches({ ...good, successful: false }, expected)).toBe(false);
    expect(outcomeMatches({ ...good, memo: "other" }, expected)).toBe(false);
    expect(outcomeMatches({ ...good, sourceAccount: payee.publicKey() }, expected)).toBe(false);
    const transfer = good.transfers[0]!;
    expect(outcomeMatches({ ...good, transfers: [{ ...transfer, to: payer.publicKey() }] }, expected)).toBe(false);
    expect(outcomeMatches({ ...good, transfers: [{ ...transfer, amount: "249.9999999" }] }, expected)).toBe(false);
    // Same code, different issuer: a spoofed "USDC".
    expect(
      outcomeMatches({ ...good, transfers: [{ ...transfer, assetIssuer: Keypair.random().publicKey() }] }, expected),
    ).toBe(false);
  });

  it("matches a sponsored wallet payment on the transfer's own sender", () => {
    const wallet = "CDL6QZ5PEGCXNTTOQYESV6VOCOFDO6ZERFBKLAM7BFJWZ5FZ5G2MLLIL";
    const sponsored = { ...expected, payer: wallet, sponsored: true };
    const sponsor = Keypair.random().publicKey();
    const onChain: TxOutcome = {
      ...good,
      memo: null,
      sourceAccount: sponsor,
      transfers: [{ ...good.transfers[0]!, from: wallet }],
    };
    expect(outcomeMatches(onChain, sponsored)).toBe(true);
    // The fee payer moving its own USDC is not the wallet paying.
    expect(outcomeMatches({ ...onChain, transfers: [{ ...onChain.transfers[0]!, from: sponsor }] }, sponsored)).toBe(false);
    expect(outcomeMatches({ ...onChain, transfers: [{ ...onChain.transfers[0]!, from: null }] }, sponsored)).toBe(false);
    // A classic expectation never accepts someone else's contract transfer.
    expect(outcomeMatches({ ...good, transfers: [{ ...good.transfers[0]!, from: wallet }] }, expected)).toBe(false);
  });
});

describe("isValidPublicKey", () => {
  it("accepts account ids and rejects secrets and junk", () => {
    expect(isValidPublicKey(payer.publicKey())).toBe(true);
    expect(isValidPublicKey(payer.secret())).toBe(false);
    expect(isValidPublicKey("GABC")).toBe(false);
  });
});
