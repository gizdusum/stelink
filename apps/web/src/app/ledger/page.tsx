import { EXPLORER, TESTNET } from "@stelink/stellar/config";
import type { Metadata } from "next";
import { Footer } from "@/components/landing/Footer";
import { Nav } from "@/components/landing/Nav";
import { shortKeyServer as shortKey } from "@/lib/short-key";
import { getDb } from "@/server/db";
import { listConfirmedPayments } from "@/server/domain/ledger";
import { getViewer } from "@/server/session";
import "../landing.css";

export const metadata: Metadata = {
  title: "Testnet ledger",
  description: "Every payment settled through Stelink on Stellar Testnet, each one checkable on a public explorer.",
};

const when = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

export default async function LedgerPage() {
  const [viewer, ledger] = await Promise.all([getViewer(), listConfirmedPayments(await getDb())]);
  return (
    <div className="lp">
      <Nav signedIn={Boolean(viewer)} />
      <main id="main" className="lp-section lg">
        <header className="lp-section-head">
          <span className="eyebrow">Stellar Testnet · test funds only</span>
          <h1>Settled payments</h1>
          <p>
            Each row is a payment a person signed in their own wallet. Stelink only lists it after reading the result back
            from the Stellar ledger, and every transaction can be checked on a public explorer. These are test funds with
            no real value; this page is not a measure of real-world volume.
          </p>
        </header>
        <dl className="lg-totals">
          <div>
            <dt>Confirmed payments</dt>
            <dd className="mono">{ledger.count.toLocaleString("en-US")}</dd>
          </div>
          <div>
            <dt>Test USDC delivered</dt>
            <dd className="mono">{ledger.total.toLocaleString("en-US", { maximumFractionDigits: 2 })}</dd>
          </div>
          <div>
            <dt>Network</dt>
            <dd className="mono">{TESTNET.id}</dd>
          </div>
        </dl>
        {ledger.entries.length === 0 ? (
          <p className="lg-empty">No payments have settled yet. Enter the demo and make the first one.</p>
        ) : (
          <div className="lg-table" role="table" aria-label="Settled payments">
            <div className="lg-row lg-head" role="row">
              <span role="columnheader">Confirmed (UTC)</span>
              <span role="columnheader">Amount</span>
              <span role="columnheader">How</span>
              <span role="columnheader">From → to</span>
              <span role="columnheader">Transaction</span>
            </div>
            {ledger.entries.map((entry) => (
              <div className="lg-row" role="row" key={entry.txHash}>
                <span role="cell">{entry.confirmedAt ? when.format(entry.confirmedAt) : "—"}</span>
                <span role="cell" className="mono lg-amount">
                  {Number(entry.amount).toLocaleString("en-US", { maximumFractionDigits: 2 })} {entry.assetCode}
                </span>
                <span role="cell">{entry.mode === "direct" ? "USDC payment" : "Paid in XLM, delivered as USDC"}</span>
                <span role="cell" className="mono">
                  {shortKey(entry.payer)} → {shortKey(entry.payee)}
                </span>
                <span role="cell">
                  <a href={EXPLORER.tx(entry.txHash)} target="_blank" rel="noreferrer noopener" className="mono">
                    {entry.txHash.slice(0, 10)}… ↗
                  </a>
                  {entry.ledger ? <small className="mono"> · ledger {entry.ledger}</small> : null}
                </span>
              </div>
            ))}
          </div>
        )}
      </main>
      <Footer />
    </div>
  );
}
