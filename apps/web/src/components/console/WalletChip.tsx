"use client";

import type { AccountSummary } from "@stelink/stellar";
import { displayAmount } from "@stelink/stellar/amounts";
import { EXPLORER, FAUCETS } from "@stelink/stellar/config";
import { useCallback, useEffect, useRef, useState } from "react";
import { walletStatusAction } from "@/app/actions/payments";
import { connectDemoWallet, connectFreighter, fundWithFriendbot, shortKey, WalletError } from "@/lib/wallet";
import { setWallet, useWallet } from "@/lib/wallet-store";

/** Connects a Stellar testnet wallet from the top bar and shows its test balances. */
export function WalletChip() {
  const wallet = useWallet();
  const [open, setOpen] = useState(false);
  const [account, setAccount] = useState<AccountSummary | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const publicKey = wallet?.publicKey ?? null;

  const load = useCallback(async (key: string) => {
    const result = await walletStatusAction(key);
    if (result.ok) setAccount(result.data);
    return result.ok ? result.data : null;
  }, []);

  // Balances are read when the wallet changes and whenever the panel is opened.
  useEffect(() => {
    if (!publicKey) return;
    let stale = false;
    walletStatusAction(publicKey)
      .then((result) => {
        if (!stale && result.ok) setAccount(result.data);
      })
      .catch(() => undefined);
    return () => {
      stale = true;
    };
  }, [publicKey, open]);

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  async function run(label: string, task: () => Promise<void>) {
    setBusy(label);
    setError(null);
    try {
      await task();
    } catch (cause) {
      setError(cause instanceof WalletError ? cause.message : "Something went wrong. Try again.");
    } finally {
      setBusy(null);
    }
  }

  const connect = (kind: "demo" | "freighter") =>
    run(kind === "demo" ? "Creating a test wallet…" : "Waiting for Freighter…", async () => {
      const connected = kind === "demo" ? await connectDemoWallet() : await connectFreighter();
      setAccount(null);
      setWallet(connected);
      const summary = await load(connected.publicKey);
      // A new demo wallet is useless until the faucet has created its account.
      if (kind === "demo" && summary && !summary.exists) {
        setBusy("Asking Friendbot for test XLM…");
        await fundWithFriendbot(connected.publicKey);
        await load(connected.publicKey);
      }
    });

  const fund = () =>
    run("Asking Friendbot for test XLM…", async () => {
      if (!publicKey) return;
      await fundWithFriendbot(publicKey);
      await load(publicKey);
    });

  const shown = wallet && account?.exists ? `${displayAmount(account.xlm)} XLM` : null;

  return (
    <div className="wallet" ref={rootRef}>
      <button
        type="button"
        className={`wallet-chip ${wallet ? "is-on" : ""}`}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((value) => !value)}
      >
        <span className="wallet-dot" aria-hidden="true" />
        {wallet ? (
          <>
            <span className="mono">{shortKey(wallet.publicKey)}</span>
            {shown && <span className="mono wallet-balance">{shown}</span>}
          </>
        ) : (
          <>
            <span className="wallet-long">Connect testnet wallet</span>
            <span className="wallet-short" aria-hidden="true">
              Wallet
            </span>
          </>
        )}
      </button>
      {open && (
        <div className="wallet-pop" role="dialog" aria-label="Testnet wallet">
          {busy && (
            <p className="pay-status" role="status">
              <span className="pulse" aria-hidden="true" /> {busy}
            </p>
          )}
          {error && (
            <p className="notice notice-error" role="alert">
              {error}
            </p>
          )}
          {wallet ? (
            <>
              <span className="eyebrow">{wallet.kind === "demo" ? "Demo wallet" : "Freighter"} · Stellar Testnet</span>
              <a href={EXPLORER.account(wallet.publicKey)} target="_blank" rel="noreferrer noopener" className="mono wallet-key">
                {wallet.publicKey}
              </a>
              <dl className="wallet-balances">
                <div>
                  <dt>Test XLM</dt>
                  <dd className="mono">{account?.exists ? displayAmount(account.xlm) : "0"}</dd>
                </div>
                <div>
                  <dt>Test USDC</dt>
                  <dd className="mono">{account?.exists && account.usdc ? displayAmount(account.usdc) : "0"}</dd>
                </div>
              </dl>
              {account && !account.exists && <p className="pay-note">This account does not exist on testnet yet. The faucet creates it.</p>}
              <button type="button" className="btn btn-primary btn-sm btn-block" onClick={fund} disabled={busy !== null}>
                Get test XLM from Friendbot
              </button>
              <p className="pay-fine">
                You pay agreements with test XLM; Stellar converts it so the provider receives USDC. More faucets:{" "}
                <a href={FAUCETS.friendbotLab} target="_blank" rel="noreferrer noopener">
                  Stellar Lab
                </a>
                ,{" "}
                <a href={FAUCETS.circleUsdc} target="_blank" rel="noreferrer noopener">
                  Circle test USDC
                </a>
                .
              </p>
              <button
                type="button"
                className="pay-link"
                onClick={() => {
                  setWallet(null);
                  setAccount(null);
                }}
                disabled={busy !== null}
              >
                Disconnect
              </button>
            </>
          ) : (
            <>
              <span className="eyebrow">Connect a Stellar testnet wallet</span>
              <p className="pay-note">You sign every payment yourself. Stelink never sees a secret key and cannot move funds.</p>
              <button type="button" className="btn btn-primary btn-sm btn-block" onClick={() => connect("demo")} disabled={busy !== null}>
                Use a demo wallet (no install)
              </button>
              <button type="button" className="btn btn-ghost btn-sm btn-block" onClick={() => connect("freighter")} disabled={busy !== null}>
                Connect Freighter
              </button>
              <p className="pay-fine">
                The demo wallet is a throwaway testnet account made in this browser and funded with test XLM by Friendbot.
                Freighter must be set to Test Net.{" "}
                <a href={FAUCETS.freighter} target="_blank" rel="noreferrer noopener">
                  Get Freighter
                </a>
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
