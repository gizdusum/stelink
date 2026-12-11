"use client";

import type { AccountSummary } from "@stelink/stellar";
import { displayAmount } from "@stelink/stellar/amounts";
import { EXPLORER } from "@stelink/stellar/config";
import { useCallback, useEffect, useState } from "react";
import {
  completeWalletLinkAction,
  prepareTrustlineAction,
  startWalletLinkAction,
  submitTrustlineAction,
  walletStatusAction,
} from "@/app/actions/payments";
import {
  connectDemoWallet,
  connectFreighter,
  fundWithFriendbot,
  shortKey,
  signTransaction,
  WalletError,
  type ConnectedWallet,
} from "@/lib/wallet";

/** Lets a provider prove they own a wallet and make it ready to receive USDC. */
export function PayoutWallet({ linkedKey }: { linkedKey: string | null }) {
  const [linked, setLinked] = useState(linkedKey);
  const [wallet, setWallet] = useState<ConnectedWallet | null>(null);
  const [account, setAccount] = useState<AccountSummary | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const refresh = useCallback(async (publicKey: string) => {
    const result = await walletStatusAction(publicKey);
    if (!result.ok) throw new WalletError(result.message);
    setAccount(result.data);
    return result.data;
  }, []);

  useEffect(() => {
    if (!linked) return;
    let stale = false;
    walletStatusAction(linked)
      .then((result) => {
        if (!stale && result.ok) setAccount(result.data);
      })
      .catch(() => undefined);
    return () => {
      stale = true;
    };
  }, [linked]);

  async function run(label: string, task: () => Promise<void>) {
    setBusy(label);
    setError(null);
    setNote(null);
    try {
      await task();
    } catch (cause) {
      setError(cause instanceof WalletError ? cause.message : "Something went wrong. Nothing changed. Try again.");
      if (!(cause instanceof WalletError)) console.error(cause);
    } finally {
      setBusy(null);
    }
  }

  const link = (kind: "demo" | "freighter") =>
    run("Linking wallet…", async () => {
      const connected = kind === "demo" ? await connectDemoWallet() : await connectFreighter();
      setWallet(connected);
      const challenge = await startWalletLinkAction(connected.publicKey);
      if (!challenge.ok) throw new WalletError(challenge.message);
      // Signing this proves the wallet is yours. It is never sent to the network.
      const signed = await signTransaction(connected, challenge.data.xdr);
      const done = await completeWalletLinkAction(signed);
      if (!done.ok) throw new WalletError(done.message);
      setLinked(done.data.publicKey);
      setNote("Wallet linked.");
    });

  const reconnect = async (): Promise<ConnectedWallet> => {
    if (wallet && wallet.publicKey === linked) return wallet;
    // Find which wallet holds the linked key so it can sign.
    const demo = await connectDemoWallet();
    if (demo.publicKey === linked) return demo;
    const freighter = await connectFreighter();
    if (freighter.publicKey !== linked) {
      throw new WalletError("The connected wallet is not the linked one. Switch account in your wallet or link a new wallet.");
    }
    return freighter;
  };

  const fund = () =>
    run("Asking Friendbot for test XLM…", async () => {
      if (!linked) return;
      await fundWithFriendbot(linked);
      await refresh(linked);
    });

  const enableUsdc = () =>
    run("Enabling USDC…", async () => {
      if (!linked) return;
      const signer = await reconnect();
      setWallet(signer);
      const prepared = await prepareTrustlineAction(linked);
      if (!prepared.ok) throw new WalletError(prepared.message);
      const signed = await signTransaction(signer, prepared.data.xdr);
      const result = await submitTrustlineAction(linked, prepared.data.hash, signed);
      if (!result.ok) throw new WalletError(result.message);
      setAccount(result.data);
      setNote("USDC is enabled. You can now be paid.");
    });

  const ready = account?.exists && account.hasUsdcTrustline;
  // A passkey wallet is a contract (C…): it holds USDC without a trustline and needs no XLM.
  const passkey = Boolean(linked?.startsWith("C"));

  return (
    <div className="pay">
      <p className="pay-status" role="status" aria-live="polite">
        {busy && (
          <>
            <span className="pulse" aria-hidden="true" /> {busy}
          </>
        )}
      </p>
      {error && (
        <p className="notice notice-error" role="alert">
          {error}
        </p>
      )}
      {note && !error && (
        <p className="notice notice-ok" role="status">
          {note}
        </p>
      )}

      {linked ? (
        <>
          <div className="pay-wallet">
            <div>
              <span className="eyebrow">{passkey ? "Passkey payout wallet" : "Payout wallet"} · Testnet</span>
              <a href={passkey ? EXPLORER.contract(linked) : EXPLORER.account(linked)} target="_blank" rel="noreferrer noopener" className="mono pay-key">
                {shortKey(linked)}
              </a>
            </div>
            <dl>
              {!passkey && (
                <div>
                  <dt>XLM</dt>
                  <dd className="mono">{account?.exists ? displayAmount(account.xlm) : "0"}</dd>
                </div>
              )}
              <div>
                <dt>USDC</dt>
                <dd className="mono">{account?.exists && account.usdc ? displayAmount(account.usdc) : "0"}</dd>
              </div>
            </dl>
          </div>
          {!passkey && account && !account.exists && (
            <div className="pay-step">
              <h4>Create the testnet account</h4>
              <p className="pay-note">Friendbot will fund it with free test XLM.</p>
              <button type="button" className="btn btn-primary" onClick={fund} disabled={busy !== null}>
                Get test XLM from Friendbot
              </button>
            </div>
          )}
          {account?.exists && !account.hasUsdcTrustline && (
            <div className="pay-step">
              <h4>Enable USDC</h4>
              <p className="pay-note">
                A Stellar account has to opt in before it can hold an asset. This one-time step lets clients pay you in
                USDC.
              </p>
              <button type="button" className="btn btn-primary" onClick={enableUsdc} disabled={busy !== null}>
                Enable USDC on this wallet
              </button>
            </div>
          )}
          {ready && (
            <p className="pay-note">
              {passkey
                ? "Ready to receive USDC. Clients pay a passkey wallet from their own passkey wallet; no trustline needed."
                : "Ready to receive USDC payments."}
            </p>
          )}
          <p className="pay-fine">
            To use a different wallet, link it below. The new one replaces this one for future payments.
          </p>
        </>
      ) : (
        <p className="pay-note">
          Link the wallet you want to be paid to. You prove it is yours by signing a message; Stelink never sees a
          secret key.
        </p>
      )}
      <div className="pay-choices">
        <button type="button" className={`btn ${linked ? "btn-ghost" : "btn-primary"}`} onClick={() => link("demo")} disabled={busy !== null}>
          {linked ? "Link demo wallet" : "Use a demo wallet"}
        </button>
        <button type="button" className="btn btn-ghost" onClick={() => link("freighter")} disabled={busy !== null}>
          {linked ? "Link Freighter" : "Connect Freighter"}
        </button>
      </div>
    </div>
  );
}
