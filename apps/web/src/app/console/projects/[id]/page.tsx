import { CATEGORY_LABELS, formatBudgetRange, formatUsd, STATUS_LABELS } from "@stelink/shared";
import { displayAmount, minorToStellarAmount } from "@stelink/stellar/amounts";
import { REFLECTOR, TESTNET } from "@stelink/stellar/config";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { CSSProperties } from "react";
import { acceptProposalAction, confirmAgreementAction, declineProposalAction } from "@/app/actions/deals";
import { closeProjectAction, publishProjectAction } from "@/app/actions/projects";
import { DealTimeline, type Stage } from "@/components/deal/DealTimeline";
import { PaymentPanel, Receipt } from "@/components/deal/PaymentPanel";
import { KickoffField } from "@/components/deal/KickoffField";
import { ProposalForm } from "@/components/deal/ProposalForm";
import { SubmitButton } from "@/components/forms/SubmitButton";
import { CATEGORY_COLORS, STATUS_COLORS } from "@/lib/colors";
import { consoleHref, countryName, formatDate, formatDays } from "@/lib/format";
import { formatKickoff } from "@/lib/kickoff";
import { toPaymentView } from "@/lib/payment-view";
import { shortKeyServer } from "@/lib/short-key";
import { WalletGate } from "@/components/console/WalletGate";
import { AgreementRecord } from "@/components/deal/AgreementRecord";
import { localValue } from "@/server/domain/oracle";
import { canonicalTerms } from "@/server/domain/registry";
import { getOracle } from "@/server/prices";
import { getDb } from "@/server/db";
import { getVerifiedWallet, walletGateOn } from "@/server/domain/wallets";
import { getAgreementForViewer, listProposals } from "@/server/domain/deals";
import { rankProviders } from "@/server/domain/matching";
import { getLatestPayment, reconcilePayment } from "@/server/domain/payments";
import { getProfile, listProviders } from "@/server/domain/profiles";
import { getProjectForViewer } from "@/server/domain/projects";
import { getPayoutAddress } from "@/server/domain/wallets";
import { requireViewer } from "@/server/session";
import { getStellar } from "@/server/stellar";

export const metadata: Metadata = { title: "Project workspace" };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ notice?: string; sent?: string }> };

export default async function WorkspacePage({ params, searchParams }: Props) {
  const { id } = await params;
  const { notice, sent } = await searchParams;
  const viewer = await requireViewer(`/console/projects/${id}`);
  const db = await getDb();
  const walletReady = !walletGateOn() || Boolean(await getVerifiedWallet(db, viewer.id));
  const project = await getProjectForViewer(db, viewer.id, id);
  if (!project) notFound();

  const isOwner = project.clientId === viewer.id;
  const [agreement, proposals, viewerProfile] = await Promise.all([
    getAgreementForViewer(db, viewer.id, project.id),
    listProposals(db, viewer.id, project.id),
    getProfile(db, viewer.id),
  ]);
  const isProvider = agreement?.providerId === viewer.id;

  let payment = agreement ? await getLatestPayment(db, viewer.id, agreement.id) : null;
  if (payment?.state === "submitted" || payment?.state === "awaiting_wallet") {
    // Bring an in-flight payment up to date with the ledger before showing it.
    payment = await reconcilePayment(db, getStellar(), payment.id).catch(() => payment);
  }

  const [providerProfile, payoutAddress, local] = agreement
    ? await Promise.all([
        getProfile(db, agreement.providerId),
        getPayoutAddress(db, agreement.providerId),
        // What the amount means in the viewer's currency, from the Reflector FX oracle.
        localValue(getOracle(), agreement.amountMinor / 100, viewerProfile?.country),
      ])
    : [null, null, null];

  const matches =
    isOwner && !agreement && project.status !== "closed"
      ? rankProviders(project, viewerProfile, await listProviders(db), 4)
      : [];
  const myProposal = !isOwner ? proposals.find((proposal) => proposal.providerId === viewer.id) : undefined;
  const openProposals = proposals.filter((proposal) => proposal.status === "sent");
  const paid = agreement?.status === "paid" || payment?.state === "confirmed";

  const stages: Stage[] = [
    { label: "Discover", hint: project.status === "draft" ? "Draft, not visible yet" : "Brief is posted", state: project.status === "draft" ? "current" : "done", color: "var(--amber)" },
    {
      label: "Match",
      hint: agreement ? "Proposal chosen" : proposals.length > 0 ? `${openProposals.length} open ${openProposals.length === 1 ? "proposal" : "proposals"}` : "Waiting for proposals",
      state: agreement ? "done" : project.status === "draft" ? "todo" : "current",
      color: "var(--coral)",
    },
    {
      label: "Agree",
      hint: !agreement ? "One version, both sides" : agreement.status === "awaiting_provider" ? "Waiting for the provider" : "Both sides accepted",
      state: !agreement ? "todo" : agreement.status === "awaiting_provider" ? "current" : "done",
      color: "var(--violet)",
    },
    {
      label: "Approve",
      hint: paid ? "Signed by the client" : payment?.state === "submitted" ? "Sent to the network" : "Client signs in their wallet",
      state: paid ? "done" : agreement && agreement.status === "active" ? "current" : "todo",
      color: "var(--teal)",
    },
    { label: "Get paid", hint: paid ? (agreement?.kickoffAt ? "Paid · kickoff confirmed" : "Confirmed on the ledger") : "USDC on Stellar testnet", state: paid ? "done" : "todo", color: "var(--mint)" },
  ];

  const usdc = agreement ? displayAmount(minorToStellarAmount(agreement.amountMinor)) : null;

  return (
    <div className="ws">
      <header className="ws-head">
        <Link href={consoleHref({ mode: isOwner ? "hire" : "work", p: project.id })} className="ck-back">
          ← Back to console
        </Link>
        <div className="ck-detail-chips">
          <span className="chip chip-accent chip-dot" style={{ "--c": CATEGORY_COLORS[project.category] } as CSSProperties}>
            {CATEGORY_LABELS[project.category]}
          </span>
          <span className="chip chip-accent" style={{ "--c": STATUS_COLORS[project.status] } as CSSProperties}>
            {STATUS_LABELS[project.status]}
          </span>
          {project.isDemo && <span className="chip">Demo project</span>}
          {project.isSandbox && <span className="chip">Your sandbox · only you can see this</span>}
        </div>
        <h1>{project.title}</h1>
        <p className="ws-sub">
          {project.clientName} · {project.locationName ?? countryName(project.clientCountry)} ·{" "}
          <span className="mono">{formatBudgetRange(project.budgetMinMinor, project.budgetMaxMinor)}</span>
        </p>
        <DealTimeline stages={stages} />
      </header>

      {!walletReady && (
        <div className="ws-notice">
          <WalletGate what="before you propose, accept or agree" />
        </div>
      )}
      {notice && (
        <p className="notice notice-error ws-notice" role="alert">
          {notice.slice(0, 240)}
        </p>
      )}
      {sent && (
        <p className="notice notice-ok ws-notice" role="status">
          Proposal sent.{agreement ? " The client accepted it, so the agreement is ready for you below." : ""}
        </p>
      )}

      <div className="ws-grid">
        <div className="ws-main">
          {isOwner && !agreement && project.status === "published" && (
            <section className="ws-card" aria-labelledby="proposals-title">
              <h2 id="proposals-title">Proposals</h2>
              {proposals.length === 0 ? (
                <p className="ws-empty">
                  No proposals yet. Providers who find your brief can send one, and it will show up here.
                </p>
              ) : (
                <ul className="ws-list">
                  {proposals.map((proposal) => (
                    <li key={proposal.id} className={`ws-offer ${proposal.status !== "sent" ? "is-muted" : ""}`}>
                      <div className="ws-offer-top">
                        <div>
                          <b>{proposal.providerName}</b>
                          {proposal.providerIsDemo && <span className="chip">Demo</span>}
                          <span className="ws-offer-meta">
                            {proposal.providerHeadline}
                            {proposal.providerCity ? ` · ${proposal.providerCity}` : ""}
                          </span>
                        </div>
                        <div className="ws-offer-price">
                          <span className="mono">{formatUsd(proposal.amountMinor)}</span>
                          <span>{formatDays(proposal.durationDays)}</span>
                        </div>
                      </div>
                      <p className="ws-offer-body">{proposal.message}</p>
                      {proposal.status === "sent" ? (
                        <div className="form-actions ws-accept-row">
                          <form action={acceptProposalAction} className="ws-accept">
                            <input type="hidden" name="projectId" value={project.id} />
                            <input type="hidden" name="id" value={proposal.id} />
                            <KickoffField id={`kickoff-${proposal.id}`} />
                            <SubmitButton className="btn btn-primary btn-sm" pendingLabel="Accepting…">
                              Accept and create agreement
                            </SubmitButton>
                          </form>
                          <form action={declineProposalAction}>
                            <input type="hidden" name="projectId" value={project.id} />
                            <input type="hidden" name="id" value={proposal.id} />
                            <SubmitButton className="btn btn-danger btn-sm" pendingLabel="Declining…">
                              Decline
                            </SubmitButton>
                          </form>
                        </div>
                      ) : (
                        <span className="chip">{proposal.status}</span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {matches.length > 0 && (
            <section className="ws-card" aria-labelledby="matches-title">
              <h2 id="matches-title">Suggested people</h2>
              <p className="ws-hint">
                Ranked only by what you and they wrote: skills, field, languages and time zones. Every point is listed.
              </p>
              <ul className="ws-list">
                {matches.map((match) => (
                  <li key={match.provider.userId} className="ws-match">
                    <div className="ws-offer-top">
                      <div>
                        <b>{match.provider.displayName}</b>
                        {match.provider.isDemo && <span className="chip">Demo</span>}
                        <span className="ws-offer-meta">
                          {match.provider.headline}
                          {match.provider.cityName ? ` · ${match.provider.cityName}` : ""}
                        </span>
                      </div>
                      <span className="mono ws-score" aria-label={`Fit ${match.score} out of 100`}>
                        {match.score}
                        <small>/100</small>
                      </span>
                    </div>
                    <ul className="ws-reasons">
                      {match.reasons.map((reason) => (
                        <li key={reason}>{reason}</li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {!isOwner && !agreement && project.status === "published" && (
            <section className="ws-card" aria-labelledby="offer-title">
              <h2 id="offer-title">{myProposal ? "Your proposal" : "Send a proposal"}</h2>
              {myProposal?.status === "declined" ? (
                <p className="ws-empty">The client declined this proposal. You can send a new one.</p>
              ) : myProposal ? (
                <p className="ws-hint">Sent {formatDate(myProposal.createdAt)}. You can update it until the client decides.</p>
              ) : (
                <p className="ws-hint">Say what you would charge and how you would do the work.</p>
              )}
              {viewerProfile ? (
                <ProposalForm
                  projectId={project.id}
                  resend={Boolean(myProposal)}
                  initial={
                    myProposal
                      ? { amount: String(myProposal.amountMinor / 100), durationDays: String(myProposal.durationDays), message: myProposal.message }
                      : {}
                  }
                />
              ) : (
                <Link href="/console/profile" className="btn btn-primary btn-sm">
                  Complete your profile first
                </Link>
              )}
            </section>
          )}

          <section className="ws-card" aria-labelledby="brief-title">
            <h2 id="brief-title">The brief</h2>
            {project.skills.length > 0 && (
              <ul className="ck-tags" aria-label="Skills">
                {project.skills.map((skill) => (
                  <li key={skill} className="tag">
                    {skill}
                  </li>
                ))}
              </ul>
            )}
            <p className="ck-detail-body">{project.description}</p>
            <dl className="ck-facts">
              <div>
                <dt>Budget</dt>
                <dd className="mono">{formatBudgetRange(project.budgetMinMinor, project.budgetMaxMinor)}</dd>
              </div>
              <div>
                <dt>Deadline</dt>
                <dd>{project.deadline ? formatDate(project.deadline) : "Flexible"}</dd>
              </div>
            </dl>
            {isOwner && (
              <div className="ck-detail-actions">
                {project.status !== "closed" && !agreement && (
                  <Link href={`/console/projects/${project.id}/edit`} className="btn btn-ghost btn-sm">
                    Edit
                  </Link>
                )}
                {project.status === "draft" && (
                  <form action={publishProjectAction}>
                    <input type="hidden" name="projectId" value={project.id} />
                    <SubmitButton className="btn btn-primary btn-sm" pendingLabel="Publishing…">
                      Publish
                    </SubmitButton>
                  </form>
                )}
                {project.status === "published" && !agreement && (
                  <form action={closeProjectAction}>
                    <input type="hidden" name="projectId" value={project.id} />
                    <SubmitButton className="btn btn-danger btn-sm" pendingLabel="Closing…">
                      Close project
                    </SubmitButton>
                  </form>
                )}
              </div>
            )}
          </section>
        </div>

        <aside className="ws-side" aria-label="Agreement and payment">
          <section className="ws-card ws-agreement" aria-labelledby="agreement-title">
            <h2 id="agreement-title">Agreement</h2>
            {!agreement ? (
              <p className="ws-empty">
                {isOwner
                  ? "Accept a proposal to create the agreement. Its terms become the single version you both sign up to."
                  : "If the client accepts your proposal, the agreement appears here for you to confirm."}
              </p>
            ) : (
              <>
                <p className="mono pay-big">
                  {usdc} USDC <small>version {agreement.version}</small>
                </p>
                {local && (
                  <p className="pay-fine">
                    ≈ {local.amount.toLocaleString("en-US", { maximumFractionDigits: 0 })} {local.currency} at today&apos;s rate ·{" "}
                    <a href={REFLECTOR.site} target="_blank" rel="noreferrer noopener">
                      Reflector FX oracle
                    </a>
                  </p>
                )}
                <dl className="pay-summary">
                  <div>
                    <dt>Client</dt>
                    <dd>{project.clientName}</dd>
                  </div>
                  <div>
                    <dt>Provider</dt>
                    <dd>
                      {providerProfile?.displayName ?? "Provider"}
                      {providerProfile?.isDemo ? " · demo" : ""}
                    </dd>
                  </div>
                  <div>
                    <dt>Delivery</dt>
                    <dd>{formatDays(agreement.durationDays)}</dd>
                  </div>
                  {agreement.kickoffAt && (
                    <div>
                      <dt>Kickoff</dt>
                      <dd>
                        {formatKickoff(agreement.kickoffAt, viewerProfile?.timezone)}
                        <span className={`ws-kickoff-state ${paid ? "is-yes" : ""}`}>
                          {paid ? "Confirmed · paid on Stellar" : "Confirmed when the client pays"}
                        </span>
                      </dd>
                    </div>
                  )}
                  <div>
                    <dt>Paid in</dt>
                    <dd>
                      USDC on {TESTNET.label} · issuer <span className="mono">{shortKeyServer(agreement.assetIssuer)}</span>
                    </dd>
                  </div>
                </dl>
                <ul className="ws-accepts">
                  <li className="is-yes">Client accepted {formatDate(agreement.clientAcceptedAt)}</li>
                  <li className={agreement.providerAcceptedAt ? "is-yes" : "is-wait"}>
                    {agreement.providerAcceptedAt
                      ? `Provider accepted ${formatDate(agreement.providerAcceptedAt)}`
                      : "Waiting for the provider to accept"}
                  </li>
                </ul>
                {agreement.status !== "awaiting_provider" && agreement.clientAcceptedAt && agreement.providerAcceptedAt && (
                  <AgreementRecord
                    agreementId={agreement.id}
                    projectId={project.id}
                    termsHash={agreement.termsHash}
                    canonicalTerms={canonicalTerms(agreement)}
                    contractId={agreement.registryContract}
                    recorder={agreement.registryRecorder}
                    txHash={agreement.registryTxHash}
                    ledger={agreement.registryLedger}
                    recordedAt={agreement.registryRecordedAt?.toISOString() ?? null}
                    error={agreement.registryError}
                  />
                )}
                {isProvider && agreement.status === "awaiting_provider" && (
                  <form action={confirmAgreementAction}>
                    <input type="hidden" name="projectId" value={project.id} />
                    <input type="hidden" name="id" value={agreement.id} />
                    <SubmitButton className="btn btn-primary btn-block" pendingLabel="Confirming…">
                      Accept these terms
                    </SubmitButton>
                  </form>
                )}
              </>
            )}
          </section>

          {agreement && agreement.status !== "awaiting_provider" && (
            <section className="ws-card" aria-labelledby="payment-title">
              <h2 id="payment-title">Payment</h2>
              {isOwner ? (
                payoutAddress || paid ? (
                  <PaymentPanel
                    agreementId={agreement.id}
                    projectId={project.id}
                    payeeName={providerProfile?.displayName ?? "The provider"}
                    payeeIsDemo={Boolean(providerProfile?.isDemo)}
                    initialPayment={payment ? toPaymentView(payment) : null}
                  />
                ) : (
                  <p className="ws-empty">
                    {providerProfile?.displayName ?? "The provider"} has not linked a wallet to receive payments yet. You
                    can pay as soon as they do.
                  </p>
                )
              ) : payment?.state === "confirmed" ? (
                <Receipt payment={toPaymentView(payment)} payeeName="You" />
              ) : project.isDemo ? (
                <p className="ws-empty">
                  Demo clients never pay: no software signs payments on Stelink. To try a real testnet payment, post a
                  project of your own and pay a demo provider.
                </p>
              ) : payoutAddress ? (
                <p className="ws-empty">Waiting for the client to pay. You will see the confirmed transaction here.</p>
              ) : (
                <>
                  <p className="ws-empty">Link a wallet so the client can pay you.</p>
                  <Link href="/console/profile#payout" className="btn btn-primary btn-sm">
                    Link a payout wallet
                  </Link>
                </>
              )}
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
