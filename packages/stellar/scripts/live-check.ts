// End-to-end check against the real Stellar testnet. Creates two throwaway
// accounts, enables USDC on the payee, then pays 25 USDC from the payer's XLM.
// Run with: pnpm --filter @stelink/stellar live
import { Keypair, TransactionBuilder } from "@stellar/stellar-sdk";
import {
  buildUsdcPayment,
  buildUsdcTrustline,
  checkSignedTransaction,
  createHorizon,
  fetchOutcome,
  getAccountSummary,
  outcomeMatches,
  StellarPaymentError,
  submitSigned,
  TESTNET,
} from "../src/index";

async function friendbot(publicKey: string) {
  const response = await fetch(`${TESTNET.friendbotUrl}?addr=${publicKey}`);
  if (!response.ok) throw new Error(`friendbot ${response.status}`);
}

const horizon = createHorizon();
const payer = Keypair.random();
const payee = Keypair.random();
console.log("payer", payer.publicKey());
console.log("payee", payee.publicKey());

// Unfunded payer is reported clearly.
await friendbot(payee.publicKey());
try {
  await buildUsdcPayment(horizon, { payer: payer.publicKey(), payee: payee.publicKey(), amount: "25.0000000", memo: "STL-live" });
  throw new Error("expected PAYEE_NO_TRUSTLINE");
} catch (error) {
  if (!(error instanceof StellarPaymentError) || error.problem !== "PAYEE_NO_TRUSTLINE") throw error;
  console.log("ok: missing trustline detected");
}

const trust = await buildUsdcTrustline(horizon, payee.publicKey());
const trustTx = TransactionBuilder.fromXDR(trust.xdr, TESTNET.passphrase);
trustTx.sign(payee);
const trustCheck = checkSignedTransaction(trustTx.toXDR(), trust.hash, payee.publicKey());
if (!trustCheck.ok) throw new Error(trustCheck.reason);
console.log("trustline:", (await submitSigned(horizon, trustCheck.tx)).status);

try {
  await buildUsdcPayment(horizon, { payer: payer.publicKey(), payee: payee.publicKey(), amount: "25.0000000", memo: "STL-live" });
  throw new Error("expected PAYER_NOT_FUNDED");
} catch (error) {
  if (!(error instanceof StellarPaymentError) || error.problem !== "PAYER_NOT_FUNDED") throw error;
  console.log("ok: unfunded payer detected");
}

await friendbot(payer.publicKey());
const prepared = await buildUsdcPayment(horizon, {
  payer: payer.publicKey(),
  payee: payee.publicKey(),
  amount: "25.0000000",
  memo: "STL-live",
});
console.log("prepared:", prepared.mode, "sendMax", prepared.sendMax, "fee", prepared.feeStroops, "hash", prepared.hash);

const tx = TransactionBuilder.fromXDR(prepared.xdr, TESTNET.passphrase);
tx.sign(payer);
const check = checkSignedTransaction(tx.toXDR(), prepared.hash, payer.publicKey());
if (!check.ok) throw new Error(check.reason);
const submitted = await submitSigned(horizon, check.tx);
console.log("submit:", submitted);

const outcome = await fetchOutcome(horizon, prepared.hash);
console.log("outcome:", JSON.stringify(outcome));
const matches = outcomeMatches(outcome, {
  payer: payer.publicKey(),
  payee: payee.publicKey(),
  amount: "25.0000000",
  memo: "STL-live",
});
console.log("payee after:", JSON.stringify(await getAccountSummary(horizon, payee.publicKey())));
console.log("unknown hash:", JSON.stringify(await fetchOutcome(horizon, "0".repeat(64))));
if (!matches) throw new Error("on-chain outcome does not match");
console.log("LIVE CHECK PASSED");
