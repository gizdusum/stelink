import "server-only";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { Asset, Horizon, Keypair, Operation, TransactionBuilder, type rpc, type Transaction, type xdr } from "@stellar/stellar-sdk";
import {
  createHorizon,
  createRpc,
  getAccountSummary,
  sendAndWait,
  sponsorCall,
  transferFunc,
  usdcAsset,
  usdcContractId,
  type SentCall,
} from "@stelink/stellar";
import { TESTNET } from "@stelink/stellar/config";
import { amountToStroops } from "@stelink/stellar/amounts";
import { dataDir } from "./env";

// Stelink's testnet sponsor: it pays network fees so passkey wallets need no
// XLM, and it hands out a little test USDC. It holds only Friendbot XLM and
// testnet USDC bought with it, never anything of value, and it is never a
// signer on a user's wallet. STELINK_SPONSOR_SECRET pins it; otherwise the
// server creates one in its data directory. STELINK_SPONSOR=off disables it.

const state = globalThis as typeof globalThis & { __stelinkSponsor?: Sponsor | null; __stelinkSponsorReady?: Promise<void> };

export type Sponsor = {
  publicKey: string;
  rpc: rpc.Server;
  /** Wraps an already validated call and sends it, paying the fee. */
  sponsor(func: xdr.HostFunction | string, auth: (xdr.SorobanAuthorizationEntry | string)[]): Promise<Transaction>;
  send(tx: Transaction, timeoutMs?: number): Promise<SentCall>;
  /** Sends `amount` test USDC from the sponsor to a wallet contract. */
  giveUsdc(to: string, amount: string): Promise<SentCall>;
};

/** Test USDC a new passkey wallet receives from the faucet. */
export const FAUCET_USDC = "25";

function sponsorKey(): Keypair | null {
  if (process.env.STELINK_SPONSOR === "off") return null;
  const fromEnv = process.env.STELINK_SPONSOR_SECRET;
  if (fromEnv) {
    try {
      return Keypair.fromSecret(fromEnv);
    } catch {
      console.error("STELINK_SPONSOR_SECRET is not a valid Stellar secret key; passkey wallets are off.");
      return null;
    }
  }
  const file = path.join(dataDir(), "sponsor.key");
  if (existsSync(file)) return Keypair.fromSecret(readFileSync(file, "utf8").trim());
  const created = Keypair.random();
  writeFileSync(file, created.secret(), { mode: 0o600 });
  return created;
}

/** Creates the account with Friendbot if needed and lets it hold USDC. */
async function prepareAccount(horizon: Horizon.Server, key: Keypair): Promise<void> {
  let summary = await getAccountSummary(horizon, key.publicKey());
  if (!summary.exists) {
    const response = await fetch(`${TESTNET.friendbotUrl}?addr=${key.publicKey()}`);
    if (!response.ok && response.status !== 400) throw new Error(`Friendbot could not fund the sponsor (${response.status}).`);
    summary = await getAccountSummary(horizon, key.publicKey());
  }
  if (summary.exists && !summary.hasUsdcTrustline) {
    const account = await horizon.loadAccount(key.publicKey());
    const tx = new TransactionBuilder(account, { fee: "1000", networkPassphrase: TESTNET.passphrase })
      .addOperation(Operation.changeTrust({ asset: usdcAsset() }))
      .setTimeout(60)
      .build();
    tx.sign(key);
    await horizon.submitTransaction(tx);
  }
}

/** Keeps a small stock of test USDC, bought with test XLM on the testnet exchange. */
async function restockUsdc(horizon: Horizon.Server, key: Keypair, needed: string): Promise<void> {
  const summary = await getAccountSummary(horizon, key.publicKey());
  if (summary.exists && summary.usdc && amountToStroops(summary.usdc) >= amountToStroops(needed)) return;
  const account = await horizon.loadAccount(key.publicKey());
  const tx = new TransactionBuilder(account, { fee: "1000", networkPassphrase: TESTNET.passphrase })
    .addOperation(
      Operation.pathPaymentStrictReceive({
        sendAsset: Asset.native(),
        sendMax: "2500",
        destination: key.publicKey(),
        destAsset: usdcAsset(),
        destAmount: "250",
        path: [],
      }),
    )
    .setTimeout(60)
    .build();
  tx.sign(key);
  await horizon.submitTransaction(tx);
}

export function getSponsor(): Sponsor | null {
  if (state.__stelinkSponsor !== undefined) return state.__stelinkSponsor;
  const key = sponsorKey();
  if (!key) return (state.__stelinkSponsor = null);
  const server = createRpc();
  const horizon = createHorizon();
  const ready = () =>
    (state.__stelinkSponsorReady ??= prepareAccount(horizon, key).catch((error) => {
      state.__stelinkSponsorReady = undefined;
      throw error;
    }));
  state.__stelinkSponsor = {
    publicKey: key.publicKey(),
    rpc: server,
    async sponsor(func, auth) {
      await ready();
      return sponsorCall(server, key, func, auth);
    },
    send: (tx, timeoutMs) => sendAndWait(server, tx, timeoutMs),
    async giveUsdc(to, amount) {
      await ready();
      await restockUsdc(horizon, key, amount);
      const account = await server.getAccount(key.publicKey());
      const tx = new TransactionBuilder(account, { fee: "10000", networkPassphrase: TESTNET.passphrase })
        .addOperation(Operation.invokeHostFunction({ func: transferFunc(usdcContractId(), key.publicKey(), to, amountToStroops(amount)), auth: [] }))
        .setTimeout(60)
        .build();
      const prepared = await server.prepareTransaction(tx);
      prepared.sign(key);
      return sendAndWait(server, prepared);
    },
  };
  return state.__stelinkSponsor;
}
