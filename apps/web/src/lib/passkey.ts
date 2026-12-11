"use client";

import { TESTNET } from "@stelink/stellar/config";
import type { SmartAccountKit } from "smart-account-kit";
import { WalletError, type ConnectedWallet } from "./wallet";

// Passkey wallets: a Stellar smart account whose only signer is a passkey on
// this device (Face ID, Touch ID, Windows Hello, a phone or a security key).
// No extension, no seed phrase, no XLM: Stelink's testnet sponsor pays the
// network fee. The kit is loaded only when someone uses a passkey.

const ACCOUNT_WASM_HASH = "c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1";
const WEBAUTHN_VERIFIER = "CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F";

let kitPromise: Promise<SmartAccountKit> | null = null;

async function getKit(): Promise<SmartAccountKit> {
  if (typeof window === "undefined" || !window.PublicKeyCredential) {
    throw new WalletError("This browser does not support passkeys. Try a recent Chrome, Safari, Edge or Firefox.");
  }
  kitPromise ??= import("smart-account-kit").then(
    ({ SmartAccountKit, IndexedDBStorage }) =>
      new SmartAccountKit({
        rpcUrl: TESTNET.rpcUrl,
        networkPassphrase: TESTNET.passphrase,
        accountWasmHash: ACCOUNT_WASM_HASH,
        webauthnVerifierAddress: WEBAUTHN_VERIFIER,
        relayerUrl: "/api/passkey/relay",
        storage: new IndexedDBStorage(),
        rpName: "Stelink",
      }),
  );
  return kitPromise;
}

/** Turns the kit's and the browser's errors into something a person can act on. */
function explain(error: unknown, fallback: string): WalletError {
  if (error instanceof WalletError) return error;
  const name = (error as { name?: string } | null)?.name ?? "";
  const message = String((error as Error | null)?.message ?? "");
  if (name === "NotAllowedError" || /cancel|not allowed|timed out/i.test(message)) {
    return new WalletError("The passkey prompt was closed. Nothing changed.");
  }
  if (/sign in/i.test(message)) return new WalletError("Sign in to Stelink first.");
  if (/too many/i.test(message)) return new WalletError(message);
  return new WalletError(fallback);
}

/** Creates a passkey and a new smart wallet for it. Stelink pays the deployment fee. */
export async function createPasskeyWallet(label: string): Promise<ConnectedWallet> {
  try {
    const kit = await getKit();
    const result = await kit.createWallet("Stelink", label.slice(0, 60) || "Stelink user", { autoSubmit: true });
    if (result.submitResult && !result.submitResult.success) {
      throw new WalletError(result.submitResult.error?.message || "The wallet could not be created on the testnet. Try again.");
    }
    return { kind: "passkey", publicKey: result.contractId };
  } catch (error) {
    throw explain(error, "The passkey wallet could not be created. Try again.");
  }
}

/** Signs in with an existing passkey and finds its wallet. */
export async function connectPasskeyWallet(): Promise<ConnectedWallet> {
  try {
    const kit = await getKit();
    const result = await kit.connectWallet({ prompt: true });
    if (!result?.contractId) throw new WalletError("No passkey wallet was found for that passkey.");
    return { kind: "passkey", publicKey: result.contractId };
  } catch (error) {
    throw explain(error, "Could not sign in with that passkey. Try again, or create a new passkey wallet.");
  }
}

/** Restores a passkey wallet session kept in this browser, without a prompt. */
export async function restorePasskeyWallet(): Promise<ConnectedWallet | null> {
  try {
    const kit = await getKit();
    const result = await kit.connectWallet();
    return result?.contractId ? { kind: "passkey", publicKey: result.contractId } : null;
  } catch {
    return null;
  }
}

/** Asks the passkey to sign one authorization (base64 XDR) and returns it signed. */
export async function signWithPasskey(wallet: ConnectedWallet, entry: string): Promise<string> {
  try {
    const kit = await getKit();
    if (kit.contractId !== wallet.publicKey) {
      const result = await kit.connectWallet({ contractId: wallet.publicKey, prompt: true });
      if (result?.contractId !== wallet.publicKey) throw new WalletError("That passkey belongs to another wallet.");
    }
    return await kit.signAuthEntry(entry, { contextRuleIds: [0] });
  } catch (error) {
    throw explain(error, "The passkey did not sign. Nothing was sent.");
  }
}

export async function forgetPasskeyWallet(): Promise<void> {
  try {
    const kit = await getKit();
    await kit.disconnect();
  } catch {
    // Nothing stored, or storage is blocked.
  }
}
