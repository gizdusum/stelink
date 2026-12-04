"use client";

import { EXPLORER } from "@stelink/stellar/config";
import { useState, useTransition } from "react";
import { checkAgreementRecordAction, recordAgreementAction } from "@/app/actions/registry";
import { shortKey } from "@/lib/wallet";
import type { RecordCheck } from "@/server/domain/registry";

export type AgreementRecordProps = {
  agreementId: string;
  projectId: string;
  termsHash: string | null;
  canonicalTerms: string;
  contractId: string | null;
  recorder: string | null;
  txHash: string | null;
  ledger: number | null;
  recordedAt: string | null;
  error: string | null;
};

/**
 * Shows the fingerprint of the accepted terms and where it sits on Stellar,
 * and lets either party read it back from the ledger to check it.
 */
export function AgreementRecord(props: AgreementRecordProps) {
  const [check, setCheck] = useState<RecordCheck | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const recorded = Boolean(props.txHash);
  const notConfigured = props.error === "not_configured";

  const verify = () =>
    start(async () => {
      setMessage(null);
      const result = await checkAgreementRecordAction(props.agreementId);
      if (result.ok) setCheck(result.data);
      else setMessage(result.message);
    });

  const retry = () =>
    start(async () => {
      setMessage(null);
      const result = await recordAgreementAction(props.agreementId, props.projectId);
      if (!result.ok) setMessage(result.message);
      else if (!result.data.recorded) setMessage(result.data.error ?? "Recording did not go through. Try again.");
    });

  return (
    <div className="rec">
      <div className="rec-head">
        <span className={`rec-dot ${recorded ? "is-on" : ""}`} aria-hidden="true" />
        <b>{recorded ? "Terms recorded on Stellar" : notConfigured ? "Terms fingerprinted" : "Not recorded on Stellar yet"}</b>
      </div>
      <p className="pay-note">
        {recorded
          ? "A SHA-256 fingerprint of the terms you both accepted is stored in a Soroban contract. If anyone changed the terms later, the fingerprint would no longer match."
          : notConfigured
            ? "This server does not record fingerprints on Stellar."
            : "Stelink writes the fingerprint when both sides have accepted. It did not go through yet."}
      </p>
      {props.termsHash && (
        <dl className="pay-summary">
          <div>
            <dt>Fingerprint</dt>
            <dd className="mono rec-hash">{props.termsHash}</dd>
          </div>
          {recorded && props.contractId && (
            <div>
              <dt>Contract</dt>
              <dd>
                <a href={EXPLORER.contract(props.contractId)} target="_blank" rel="noreferrer noopener" className="mono">
                  {shortKey(props.contractId)} ↗
                </a>
              </dd>
            </div>
          )}
          {recorded && props.txHash && props.txHash !== "recorded-earlier" && (
            <div>
              <dt>Transaction</dt>
              <dd>
                <a href={EXPLORER.tx(props.txHash)} target="_blank" rel="noreferrer noopener" className="mono">
                  {props.txHash.slice(0, 10)}… ↗
                </a>
                {props.ledger ? <span className="mono"> · ledger {props.ledger}</span> : null}
              </dd>
            </div>
          )}
          {recorded && props.recorder && (
            <div>
              <dt>Recorded by</dt>
              <dd>
                Stelink ·{" "}
                <a href={EXPLORER.account(props.recorder)} target="_blank" rel="noreferrer noopener" className="mono">
                  {shortKey(props.recorder)}
                </a>
              </dd>
            </div>
          )}
        </dl>
      )}
      <div className="rec-actions">
        {recorded && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={verify} disabled={pending}>
            {pending ? "Reading the ledger…" : "Check against the ledger"}
          </button>
        )}
        {!recorded && !notConfigured && (
          <button type="button" className="btn btn-primary btn-sm" onClick={retry} disabled={pending}>
            {pending ? "Recording…" : "Record on Stellar"}
          </button>
        )}
      </div>
      <div role="status" aria-live="polite">
        {check?.state === "matches" && (
          <p className="rec-ok">✓ The ledger holds this exact fingerprint (ledger {check.ledger}). The terms are unchanged.</p>
        )}
        {check?.state === "mismatch" && <p className="notice notice-error">The ledger holds a different fingerprint. These terms have changed since they were recorded.</p>}
        {check?.state === "missing" && <p className="notice notice-error">No record was found on the ledger.</p>}
        {message && <p className="notice notice-error">{message}</p>}
      </div>
      <details className="rec-details">
        <summary>How to check it yourself</summary>
        <p className="pay-fine">
          The fingerprint is the SHA-256 of this exact text. The scope line is the SHA-256 of the agreed scope. The
          contract keeps one write-once record per agreement under the recorder&apos;s address.
        </p>
        <pre className="rec-terms mono">{props.canonicalTerms}</pre>
      </details>
    </div>
  );
}
