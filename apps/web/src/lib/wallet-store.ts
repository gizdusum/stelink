"use client";

import { useSyncExternalStore } from "react";
import { connectDemoWallet, type ConnectedWallet } from "./wallet";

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
  current = wallet;
  try {
    if (wallet) window.localStorage.setItem(REMEMBER, wallet.kind);
    else window.localStorage.removeItem(REMEMBER);
  } catch {
    // Storage may be blocked; the wallet then lasts for this page only.
  }
  emit();
}

/** The demo wallet lives in this browser, so it can come back without asking. Freighter is never reconnected silently. */
function restore() {
  if (restored) return;
  restored = true;
  try {
    if (window.localStorage.getItem(REMEMBER) !== "demo") return;
  } catch {
    return;
  }
  void connectDemoWallet()
    .then((wallet) => {
      if (!current) {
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
