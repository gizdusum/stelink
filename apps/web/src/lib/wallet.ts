"use client";

import { TESTNET } from "@stelink/stellar/config";

export type WalletKind = "freighter" | "demo" | "passkey";
export type ConnectedWallet = { kind: WalletKind; publicKey: string };

const DEMO_KEY = "stelink.demoWallet.v1";

export class WalletError extends Error {}

/** Freighter is a browser extension; it reports itself only when installed. */
export async function connectFreighter(): Promise<ConnectedWallet> {
  const freighter = await import("@stellar/freighter-api");
  const status = await freighter.isConnected();
  if (status.error || !status.isConnected) {
    throw new WalletError("Freighter was not found in this browser. Install it, or use the demo wallet instead.");
  }
  const access = await freighter.requestAccess();
  if (access.error || !access.address) {
    throw new WalletError(access.error?.message || "Freighter did not share an address.");
  }
  const details = await freighter.getNetworkDetails();
  if (details.error || details.networkPassphrase !== TESTNET.passphrase) {
    throw new WalletError('Freighter is not on Testnet. Open Freighter, switch the network to "Test Net" and try again.');
  }
  return { kind: "freighter", publicKey: access.address };
}

function readDemoSecret(): string | null {
  try {
    return window.localStorage.getItem(DEMO_KEY);
  } catch {
    return null;
  }
}

/**
 * A throwaway testnet keypair kept in this browser only. It exists so a
 * visitor can try a payment without installing a wallet. The secret never
 * leaves the browser and has no value outside testnet.
 */
export async function connectDemoWallet(): Promise<ConnectedWallet> {
  const { Keypair } = await import("@stellar/stellar-sdk");
  let secret = readDemoSecret();
  let keypair = null;
  if (secret) {
    try {
      keypair = Keypair.fromSecret(secret);
    } catch {
      secret = null;
    }
  }
  if (!keypair) {
    keypair = Keypair.random();
    try {
      window.localStorage.setItem(DEMO_KEY, keypair.secret());
    } catch {
      // Private browsing: the wallet lasts for this page only.
    }
    demoFallback = keypair.secret();
  }
  return { kind: "demo", publicKey: keypair.publicKey() };
}

let demoFallback: string | null = null;

/** Asks the testnet faucet to create and fund an account with test XLM. */
export async function fundWithFriendbot(publicKey: string): Promise<void> {
  const response = await fetch(`${TESTNET.friendbotUrl}?addr=${encodeURIComponent(publicKey)}`);
  if (response.ok) return;
  const body = await response.text().catch(() => "");
  // Friendbot answers 400 when the account is already funded; that is fine.
  if (response.status === 400 && /already|exist|funded/i.test(body)) return;
  throw new WalletError("The testnet faucet did not respond. Try again in a few seconds.");
}

/** Signs a prepared transaction with the connected wallet and returns the signed XDR. */
export async function signTransaction(wallet: ConnectedWallet, xdr: string): Promise<string> {
  if (wallet.kind === "passkey") throw new WalletError("Passkey wallets sign authorizations, not transactions.");
  if (wallet.kind === "freighter") {
    const freighter = await import("@stellar/freighter-api");
    const result = await freighter.signTransaction(xdr, {
      networkPassphrase: TESTNET.passphrase,
      address: wallet.publicKey,
    });
    if (result.error || !result.signedTxXdr) {
      throw new WalletError(result.error?.message || "The transaction was not signed.");
    }
    return result.signedTxXdr;
  }
  const { Keypair, TransactionBuilder } = await import("@stellar/stellar-sdk");
  const secret = readDemoSecret() ?? demoFallback;
  if (!secret) throw new WalletError("The demo wallet is no longer available in this browser. Connect it again.");
  const keypair = Keypair.fromSecret(secret);
  if (keypair.publicKey() !== wallet.publicKey) throw new WalletError("The demo wallet changed. Connect it again.");
  const tx = TransactionBuilder.fromXDR(xdr, TESTNET.passphrase);
  tx.sign(keypair);
  return tx.toXDR();
}

export const WALLET_LABEL: Record<WalletKind, string> = {
  passkey: "Passkey wallet",
  demo: "Demo wallet",
  freighter: "Freighter",
};

export function shortKey(publicKey: string): string {
  return `${publicKey.slice(0, 5)}…${publicKey.slice(-5)}`;
}
