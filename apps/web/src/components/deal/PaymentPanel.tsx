"use client";

import type { AccountSummary } from "@stelink/stellar";
import { displayAmount } from "@stelink/stellar/amounts";
import { EXPLORER, FAUCETS, REFLECTOR, TESTNET } from "@stelink/stellar/config";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  preparePaymentAction,
  refreshPaymentAction,
  submitPaymentAction,
  walletStatusAction,
} from "@/app/actions/payments";
import { OPEN_WALLET_EVENT } from "@/components/console/WalletChip";
import { signWithPasskey } from "@/lib/passkey";
import type { PaymentView } from "@/lib/payment-view";
import {
  connectDemoWallet,
  connectFreighter,
  fundWithFriendbot,
  shortKey,
  signTransaction,
  WALLET_LABEL,
  WalletError,
} from "@/lib/wallet";
import { setWallet, useWallet } from "@/lib/wallet-store";

type Props = {
  agreementId: string;
  projectId: string;
  payeeName: string;
  payeeIsDemo: boolean;
  /** The latest payment for this agreement, as the server knows it. */
  initialPayment: PaymentView | null;
};

type Busy = null | "connect" | "fund" | "prepare" | "sign" | "passkey" | "send";

const BUSY_LABEL: Record<Exclude<Busy, null>, string> = {
  connect: "Connecting wallet…",
  fund: "Asking the testnet faucet for test XLM…",
  prepare: "Preparing the payment and checking the exchange rate…",
  sign: "Waiting for your signature…",
  passkey: "Approve the payment with your passkey…",
  send: "Sending to the Stellar testnet and waiting for the ledger…",
};

const stroopsToXlm = (stroops: string) => (Number(stroops) / 10_000_000).toFixed(5);
/** Passkey wallets are contracts; the explorer shows them on a contract page. */
const addressLink = (address: string) => (address.startsWith("C") ? EXPLORER.contract(address) : EXPLORER.account(address));

/** The payer's side of a payment: connect, review, sign, then watch it settle. */
export function PaymentPanel({ agreementId, projectId, payeeName, payeeIsDemo, initialPayment }: Props) {
  const router = useRouter();
  const wallet = useWallet();
  const walletKey = wallet?.publicKey ?? null;
  const [account, setAccount] = useState<AccountSummary | null>(null);
  const [payment, setPayment] = useState<PaymentView | null>(initialPayment);
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  const statusRef = useRef<HTMLParagraphElement>(null);

  const state = payment?.state ?? null;
  const settled = state === "confirmed";
  const inFlight = state === "submitted";
  // An unsigned request from an earlier visit is not resumed; the payer reviews a fresh one.
  const review = state === "awaiting_wallet" && wallet?.publicKey === payment?.payerPublicKey ? payment : null;

  const loadAccount = useCallback(async (publicKey: string) => {
    const result = await walletStatusAction(publicKey);
    if (!result.ok) throw new WalletError(result.message);
    setAccount(result.data);
    return result.data;
  }, []);

  // The wallet may have been connected from the top bar; read its balances here too.
  useEffect(() => {
    if (!walletKey) return;
    let stale = false;
    walletStatusAction(walletKey)
      .then((result) => {
        if (!stale && result.ok) setAccount(result.data);
      })
      .catch(() => undefined);
    return () => {
      stale = true;
    };
  }, [walletKey]);

  async function run(kind: Exclude<Busy, null>, task: () => Promise<void>) {
    setBusy(kind);
    setError(null);
    try {
      await task();
    } catch (cause) {
      setError(cause instanceof WalletError ? cause.message : "Something went wrong. Nothing was charged. Try again.");
      if (!(cause instanceof WalletError)) console.error(cause);
    } finally {
      setBusy(null);
      statusRef.current?.focus();
    }
  }

  const connect = (kind: "demo" | "freighter") =>
    run("connect", async () => {
      const connected = kind === "demo" ? await connectDemoWallet() : await connectFreighter();
      setWallet(connected);
      setPayment((current) => (current?.state === "awaiting_wallet" ? null : current));
      const summary = await loadAccount(connected.publicKey);
      // A brand-new demo wallet is funded straight away so the visitor is not stopped by an empty account.
      if (kind === "demo" && !summary.exists) {
        setBusy("fund");
        await fundWithFriendbot(connected.publicKey);
        await loadAccount(connected.publicKey);
      }
    });

  const fund = () =>
    run("fund", async () => {
      if (!wallet) return;
      await fundWithFriendbot(wallet.publicKey);
      await loadAccount(wallet.publicKey);
    });

  const prepare = () =>
    run("prepare", async () => {
      if (!wallet) return;
      const result = await preparePaymentAction(agreementId, wallet.publicKey);
      if (!result.ok) throw new WalletError(result.message);
      setPayment(result.data);
    });

  const signAndSend = () =>
    run(wallet?.kind === "passkey" ? "passkey" : "sign", async () => {
      if (!wallet || !review) return;
      let signed: string;
      if (review.mode === "sponsored") {
        // The passkey signs one authorization: this exact transfer, to this recipient, for this amount.
        const { entry } = JSON.parse(review.unsignedXdr) as { entry: string };
        signed = await signWithPasskey(wallet, entry);
      } else {
        signed = await signTransaction(wallet, review.unsignedXdr);
      }
      setBusy("send");
      const result = await submitPaymentAction(review.id, signed, projectId);
      if (!result.ok) throw new WalletError(result.message);
      setPayment(result.data);
      if (result.data.state === "confirmed") router.refresh();
      void loadAccount(wallet.publicKey).catch(() => undefined);
    });

  // While a payment is in flight, keep asking the ledger until it settles.
  useEffect(() => {
    if (!inFlight) return;
    let stopped = false;
    let attempts = 0;
    const timer = window.setInterval(async () => {
      attempts++;
      const result = await refreshPaymentAction(agreementId, projectId);
      if (stopped || !result.ok || !result.data) return;
      setPayment(result.data);
      if (result.data.state !== "submitted") {
        window.clearInterval(timer);
        router.refresh();
      } else if (attempts > 120) {
        window.clearInterval(timer);
      }
    }, 3000);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [inFlight, agreementId, projectId, router]);

  if (settled && payment) return <Receipt payment={payment} payeeName={payeeName} />;

  const needsFunding = wallet && account && !account.exists;
  const passkey = wallet?.kind === "passkey";
  const openWalletMenu = () => window.dispatchEvent(new Event(OPEN_WALLET_EVENT));

  return (
    <div className="pay">
      <p className="pay-status" role="status" aria-live="polite" tabIndex={-1} ref={statusRef}>
        {busy ? (
          <>
            <span className="pulse" aria-hidden="true" /> {BUSY_LABEL[busy]}
          </>
        ) : inFlight ? (
          <>
            <span className="pulse" aria-hidden="true" /> Sent. Waiting for the ledger to confirm…
          </>
        ) : null}
      </p>

      {error && (
        <p className="notice notice-error" role="alert">
          {error}
        </p>
      )}
      {!busy && (state === "failed" || state === "expired") && payment && (
        <p className="notice notice-error" role="alert">
          {payment.failureReason ?? "That payment did not go through. Nothing was charged."}
        </p>
      )}

      {inFlight && payment ? (
        <p className="pay-note">
          Transaction{" "}
          <a href={EXPLORER.tx(payment.txHash)} target="_blank" rel="noreferrer noopener" className="mono">
            {payment.txHash.slice(0, 10)}…
          </a>{" "}
          was sent. This page updates by itself.
        </p>
      ) : !wallet ? (
        <div className="pay-step">
          <h4>1. Connect a Stellar testnet wallet</h4>
          <p className="pay-note">
            You pay with test XLM and sign the payment yourself. Stelink never sees a secret key and cannot move funds
            for you.
          </p>
          <div className="pay-choices">
            <button type="button" className="btn btn-primary" onClick={openWalletMenu} disabled={busy !== null}>
              Use a passkey wallet
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => connect("demo")} disabled={busy !== null}>
              Use a demo wallet
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => connect("freighter")} disabled={busy !== null}>
              Connect Freighter
            </button>
          </div>
          <p className="pay-fine">
            A passkey wallet is set up from the wallet menu at the top with Face ID, Touch ID or your phone, and pays in
            test USDC with no network fee. The demo wallet is a throwaway testnet account created in this browser and
            funded by Friendbot. No install needed.{" "}
            <a href={FAUCETS.freighter} target="_blank" rel="noreferrer noopener">
              Get Freighter
            </a>
          </p>
        </div>
      ) : (
        <>
          <div className="pay-wallet">
            <div>
              <span className="eyebrow">{WALLET_LABEL[wallet.kind]} · Testnet</span>
              <a href={addressLink(wallet.publicKey)} target="_blank" rel="noreferrer noopener" className="mono pay-key">
                {shortKey(wallet.publicKey)}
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
            <button
              type="button"
              className="pay-link"
              onClick={() => {
                setWallet(null);
                setAccount(null);
                setError(null);
              }}
              disabled={busy !== null}
            >
              Change
            </button>
          </div>

          {needsFunding && passkey ? (
            <div className="pay-step">
              <h4>This passkey wallet is not on the testnet</h4>
              <p className="pay-note">Open the wallet menu at the top to set it up again.</p>
              <button type="button" className="btn btn-primary" onClick={openWalletMenu} disabled={busy !== null}>
                Open wallet menu
              </button>
            </div>
          ) : needsFunding ? (
            <div className="pay-step">
              <h4>This wallet has no testnet account yet</h4>
              <p className="pay-note">Friendbot, the testnet faucet, will create it with 10,000 test XLM. It is free.</p>
              <button type="button" className="btn btn-primary" onClick={fund} disabled={busy !== null}>
                Get test XLM from Friendbot
              </button>
              <p className="pay-fine">
                Or use the faucet in{" "}
                <a href={FAUCETS.friendbotLab} target="_blank" rel="noreferrer noopener">
                  Stellar Lab
                </a>{" "}
                with your wallet address, then come back.
              </p>
            </div>
          ) : !review ? (
            <div className="pay-step">
              <h4>2. Review the payment</h4>
              <p className="pay-note">
                We will work out the exact transaction and show it to you before anything is signed.
              </p>
              <button type="button" className="btn btn-primary" onClick={prepare} disabled={busy !== null}>
                Review payment
              </button>
            </div>
          ) : (
            <div className="pay-step">
              <h4>3. Check and sign</h4>
              <dl className="pay-summary">
                <div>
                  <dt>{payeeName} receives</dt>
                  <dd className="mono pay-big">
                    {displayAmount(review.amount)} {review.assetCode}
                  </dd>
                </div>
                <div>
                  <dt>You pay</dt>
                  <dd className="mono">
                    {review.mode === "path" && review.sendMax
                      ? `at most ${displayAmount(review.sendMax)} XLM`
                      : `${displayAmount(review.amount)} ${review.assetCode}${review.mode === "sponsored" ? " from your passkey wallet" : ""}`}
                  </dd>
                </div>
                <div>
                  <dt>To</dt>
                  <dd>
                    <a href={addressLink(review.payeePublicKey)} target="_blank" rel="noreferrer noopener" className="mono">
                      {shortKey(review.payeePublicKey)}
                    </a>
                    {payeeIsDemo ? " · demo payout account" : ""}
                  </dd>
                </div>
                <div>
                  <dt>Asset issuer</dt>
                  <dd className="mono">{shortKey(review.assetIssuer)} · Circle testnet</dd>
                </div>
                {review.market && (
                  <div>
                    <dt>
                      Market check{" "}
                      <a href={REFLECTOR.site} target="_blank" rel="noreferrer noopener" className="pay-src">
                        Reflector
                      </a>
                    </dt>
                    <dd>
                      Provider receives ≈ ${review.market.receivedUsd.toFixed(2)}
                      {review.market.maxSpendUsd !== null && (
                        <>
                          {" "}
                          · you spend at most ≈ ${review.market.maxSpendUsd.toFixed(2)} at 1 XLM = ${review.market.xlmUsd?.toFixed(4)}
                        </>
                      )}
                      {review.market.premiumPct !== null && Math.abs(review.market.premiumPct) > 5 && (
                        <span className="pay-warn">
                          {" "}
                          · {Math.abs(review.market.premiumPct).toFixed(0)}% {review.market.premiumPct > 0 ? "above" : "below"} market.
                          Testnet order books are not real markets, so gaps like this are normal here
                          {review.market.premiumPct > 0 ? "; with real funds it would be a reason not to sign" : ""}.
                        </span>
                      )}
                    </dd>
                  </div>
                )}
                <div>
                  <dt>Network fee</dt>
                  <dd className="mono">
                    {review.mode === "sponsored" ? "paid by Stelink (testnet sponsor)" : `up to ${stroopsToXlm(review.feeStroops)} XLM`}
                  </dd>
                </div>
                <div>
                  <dt>Network</dt>
                  <dd>{TESTNET.label} · reference {review.memo}</dd>
                </div>
              </dl>
              {review.mode === "sponsored" && (
                <p className="pay-fine">
                  Your passkey approves exactly this transfer: this amount, to this recipient, once. Stelink wraps it in a
                  transaction and pays the network fee, but cannot change it; your wallet checks the signature on the
                  ledger.
                </p>
              )}
              {review.mode === "path" && (
                <p className="pay-fine">
                  Your wallet holds no test USDC, so your test XLM is converted on Stellar&apos;s built-in exchange in the
                  same transaction. The recipient still gets the exact USDC amount, or nothing happens at all.
                </p>
              )}
              <div className="pay-choices">
                <button type="button" className="btn btn-primary" onClick={signAndSend} disabled={busy !== null}>
                  {review.mode === "sponsored" ? "Approve with passkey" : "Sign and send"}
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => setPayment(null)} disabled={busy !== null}>
                  Cancel
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function Receipt({ payment, payeeName }: { payment: PaymentView; payeeName: string }) {
  return (
    <div className="pay pay-receipt">
      <span className="chip chip-accent chip-dot">Paid · confirmed on the ledger</span>
      <p className="mono pay-big">
        {displayAmount(payment.amount)} {payment.assetCode}
      </p>
      <dl className="pay-summary">
        <div>
          <dt>To</dt>
          <dd>
            {payeeName} ·{" "}
            <a href={addressLink(payment.payeePublicKey)} target="_blank" rel="noreferrer noopener" className="mono">
              {shortKey(payment.payeePublicKey)}
            </a>
          </dd>
        </div>
        <div>
          <dt>From</dt>
          <dd className="mono">
            {shortKey(payment.payerPublicKey)}
            {payment.mode === "sponsored" ? " · passkey wallet" : ""}
          </dd>
        </div>
        <div>
          <dt>Ledger</dt>
          <dd className="mono">{payment.ledger ?? "—"}</dd>
        </div>
        <div>
          <dt>Network</dt>
          <dd>{TESTNET.label}</dd>
        </div>
      </dl>
      <a href={EXPLORER.tx(payment.txHash)} target="_blank" rel="noreferrer noopener" className="btn btn-ghost btn-sm">
        Verify on Stellar Expert ↗
      </a>
      <p className="pay-fine mono">{payment.txHash}</p>
    </div>
  );
}
