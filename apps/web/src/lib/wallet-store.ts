"use client";

import { useSyncExternalStore } from "react";
import { connectDemoWallet, type ConnectedWallet } from "./wallet";
import { forgetPasskeyWallet, restorePasskeyWallet } from "./passkey";

// One connected wallet for the whole console, shared by the top bar and the
// payment panel. Only the public key and the kind of wallet are kept here.

const REMEMBER = "stelink.wallet.kind";
let current: ConnectedWallet | null = null;
let restored = false;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

export function setWallet(wallet: ConnectedWallet | null) {
  if (!wallet && current?.kind === "passkey") void forgetPasskeyWallet();
  current = wallet;
  try {
    if (wallet) window.localStorage.setItem(REMEMBER, wallet.kind);
    else window.localStorage.removeItem(REMEMBER);
  } catch {
    // Storage may be blocked; the wallet then lasts for this page only.
  }
  emit();
}

/**
 * The demo wallet and a passkey session live in this browser, so they can come
 * back without asking (a passkey still prompts before every signature).
 * Freighter is never reconnected silently.
 */
function restore() {
  if (restored) return;
  restored = true;
  let kind: string | null = null;
  try {
    kind = window.localStorage.getItem(REMEMBER);
  } catch {
    return;
  }
  if (kind !== "demo" && kind !== "passkey") return;
  void (kind === "demo" ? connectDemoWallet() : restorePasskeyWallet())
    .then((wallet) => {
      if (wallet && !current) {
        current = wallet;
        emit();
      }
    })
    .catch(() => undefined);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  restore();
  return () => listeners.delete(listener);
}

export function useWallet(): ConnectedWallet | null {
  return useSyncExternalStore(subscribe, () => current, () => null);
}
