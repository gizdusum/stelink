"use client";

import type { AccountSummary } from "@stelink/stellar";
import { displayAmount } from "@stelink/stellar/amounts";
import { EXPLORER, FAUCETS } from "@stelink/stellar/config";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { completeWalletLinkAction, startWalletLinkAction, walletStatusAction } from "@/app/actions/payments";
import {
  connectDemoWallet,
  connectFreighter,
  fundWithFriendbot,
  shortKey,
  signTransaction,
  WalletError,
  type ConnectedWallet,
} from "@/lib/wallet";
import { setWallet, useWallet } from "@/lib/wallet-store";

/** Other parts of the console open the wallet panel with this event. */
export const OPEN_WALLET_EVENT = "stelink:open-wallet";

/**
 * Connects a Stellar testnet wallet from the top bar and walks through the
 * three things Stelink needs before anyone can act: a connected wallet, test
 * XLM from the faucet, and a signature proving the wallet is theirs.
 */
export function WalletChip({ verifiedKey }: { verifiedKey: string | null }) {
  const router = useRouter();
  const wallet = useWallet();
  const [open, setOpen] = useState(false);
  const [account, setAccount] = useState<AccountSummary | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const publicKey = wallet?.publicKey ?? null;
  const live = account?.exists ? account : null;
  const funded = live !== null;
  const verified = Boolean(publicKey && verifiedKey === publicKey);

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
    const show = () => setOpen(true);
    window.addEventListener(OPEN_WALLET_EVENT, show);
    return () => window.removeEventListener(OPEN_WALLET_EVENT, show);
  }, []);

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

  /** Signs a challenge that is never sent to the network; the signature proves ownership. */
  async function verify(target: ConnectedWallet) {
    setBusy(target.kind === "freighter" ? "Approve the signature in Freighter…" : "Verifying the wallet…");
    const challenge = await startWalletLinkAction(target.publicKey);
    if (!challenge.ok) throw new WalletError(challenge.message);
    const signed = await signTransaction(target, challenge.data.xdr);
    const done = await completeWalletLinkAction(signed);
    if (!done.ok) throw new WalletError(done.message);
    router.refresh();
  }

  const connect = (kind: "demo" | "freighter") =>
    run(kind === "demo" ? "Creating a test wallet…" : "Waiting for Freighter…", async () => {
      const connected = kind === "demo" ? await connectDemoWallet() : await connectFreighter();
      setAccount(null);
      setWallet(connected);
      const summary = await load(connected.publicKey);
      // A wallet that already holds test XLM only needs to be verified.
      if (summary?.exists && verifiedKey !== connected.publicKey) await verify(connected);
    });

  const fund = () =>
    run("Asking the faucet for test XLM…", async () => {
      if (!wallet) return;
      await fundWithFriendbot(wallet.publicKey);
      await load(wallet.publicKey);
      if (verifiedKey !== wallet.publicKey) await verify(wallet);
    });

  const verifyNow = () =>
    run("Verifying the wallet…", async () => {
      if (wallet) await verify(wallet);
    });

  const ready = verified && funded;
  const stepsLeft = !wallet ? 3 : !funded ? 2 : !verified ? 1 : 0;

  return (
    <div className="wallet" ref={rootRef}>
      <button
        type="button"
        className={`wallet-chip ${ready ? "is-on" : wallet ? "is-part" : ""}`}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={wallet ? undefined : "Connect testnet wallet"}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="wallet-dot" aria-hidden="true" />
        {wallet ? (
          <>
            <span className="mono">{shortKey(wallet.publicKey)}</span>
            <span className="mono wallet-balance">{ready ? `${displayAmount(live?.xlm ?? "0")} XLM` : `${stepsLeft} step${stepsLeft === 1 ? "" : "s"} left`}</span>
          </>
        ) : (
          verifiedKey ? (
            <>
              <span className="mono">{shortKey(verifiedKey)}</span>
              <span className="wallet-balance">reconnect</span>
            </>
          ) : (
          <>
            <span className="wallet-long">Connect testnet wallet</span>
            <span className="wallet-short" aria-hidden="true">
              Wallet
            </span>
          </>
          )
        )}
      </button>
      {open && (
        <div className="wallet-pop" role="dialog" aria-label="Testnet wallet">
          <ol className="wallet-steps">
            <li className={wallet ? "is-done" : "is-next"}>
              <b>Connect a wallet</b>
              <span>{wallet ? `${wallet.kind === "demo" ? "Demo wallet" : "Freighter"} on Stellar Testnet` : "Freighter, or a no-install demo wallet"}</span>
            </li>
            <li className={funded ? "is-done" : wallet ? "is-next" : ""}>
              <b>Get test XLM from the faucet</b>
              <span>{funded ? `${displayAmount(live?.xlm ?? "0")} test XLM` : "Friendbot creates the account with 10,000 test XLM"}</span>
            </li>
            <li className={verified ? "is-done" : funded ? "is-next" : ""}>
              <b>Verify it is yours</b>
              <span>{verified ? "Ownership proven by signature" : "Sign a message; nothing is sent to the network"}</span>
            </li>
          </ol>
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
          {!wallet && (
            <>
              <button type="button" className="btn btn-primary btn-sm btn-block" onClick={() => connect("demo")} disabled={busy !== null}>
                Use a demo wallet (no install)
              </button>
              <button type="button" className="btn btn-ghost btn-sm btn-block" onClick={() => connect("freighter")} disabled={busy !== null}>
                Connect Freighter
              </button>
              <p className="pay-fine">
                You sign everything yourself. Stelink never sees a secret key and cannot move funds. The demo wallet is a
                throwaway testnet account kept in this browser. Freighter must be set to Test Net.{" "}
                <a href={FAUCETS.freighter} target="_blank" rel="noreferrer noopener">
                  Get Freighter
                </a>
              </p>
            </>
          )}
          {wallet && (
            <>
              <a href={EXPLORER.account(wallet.publicKey)} target="_blank" rel="noreferrer noopener" className="mono wallet-key">
                {wallet.publicKey}
              </a>
              {funded && (
                <dl className="wallet-balances">
                  <div>
                    <dt>Test XLM</dt>
                    <dd className="mono">{displayAmount(live?.xlm ?? "0")}</dd>
                  </div>
                  <div>
                    <dt>Test USDC</dt>
                    <dd className="mono">{live?.usdc ? displayAmount(live.usdc) : "0"}</dd>
                  </div>
                </dl>
              )}
              {account && !funded && (
                <button type="button" className="btn btn-primary btn-sm btn-block" onClick={fund} disabled={busy !== null}>
                  Get test XLM from Friendbot
                </button>
              )}
              {funded && !verified && (
                <button type="button" className="btn btn-primary btn-sm btn-block" onClick={verifyNow} disabled={busy !== null}>
                  Verify this wallet
                </button>
              )}
              {ready && (
                <button type="button" className="btn btn-ghost btn-sm btn-block" onClick={fund} disabled={busy !== null}>
                  Top up from Friendbot
                </button>
              )}
              <p className="pay-fine">
                You pay agreements with test XLM; Stellar converts it so the provider receives USDC. Other faucets:{" "}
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
          )}
        </div>
      )}
    </div>
  );
}
