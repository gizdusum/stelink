// Creates the testnet account that receives payments made to demo providers,
// and enables USDC on it. Prints only the public key; the secret is discarded
// because the app never needs to sign for this account.
// Run again after a testnet reset and put the key in STELINK_DEMO_PAYEE.
import { Keypair, TransactionBuilder } from "@stellar/stellar-sdk";
import { buildUsdcTrustline, checkSignedTransaction, createHorizon, getAccountSummary, submitSigned, TESTNET } from "../src/index";

const horizon = createHorizon();
const keypair = Keypair.random();
const funded = await fetch(`${TESTNET.friendbotUrl}?addr=${keypair.publicKey()}`);
if (!funded.ok) throw new Error(`friendbot ${funded.status}`);
const trust = await buildUsdcTrustline(horizon, keypair.publicKey());
const tx = TransactionBuilder.fromXDR(trust.xdr, TESTNET.passphrase);
tx.sign(keypair);
const check = checkSignedTransaction(tx.toXDR(), trust.hash, keypair.publicKey());
if (!check.ok) throw new Error(check.reason);
const result = await submitSigned(horizon, check.tx);
if (result.status !== "accepted") throw new Error(JSON.stringify(result));
console.log("DEMO_PAYEE", keypair.publicKey(), JSON.stringify(await getAccountSummary(horizon, keypair.publicKey())));
