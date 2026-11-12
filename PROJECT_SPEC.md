# STELINK: Master Product & Engineering Specification

**Status:** Planning / early development. **Date:** 2026-11-08. **Owner:** Independent solo builder. **Public domain:** https://stelink.app. **Language:** English-first. **Ecosystem:** Stellar.

> This document is a detailed working brief for Claude Code. It contains **planned** architecture and features, not a claim that they already exist. Inspect the actual repository before coding. Decisions marked **TBD** require owner confirmation.

## 1. Executive vision

Stelink is an AI-assisted opportunity and trusted-payments network for individuals, freelancers, service providers, and small businesses. It helps people discover relevant work, find collaborators, define a project, and get paid across borders using USDC on Stellar. Its promise is **“Find work. Build trust. Get paid.”** The longer-term ambition is a broadly useful network for everyday economic opportunities, but the initial wedge is cross-border digital freelance services.

### Human story and motivation
The idea emerged during a conversation the founder had with their seven-year-old daughter, raising a simple question: why do people with useful skills struggle to meet the right opportunities? The founder is personally motivated to make this useful beyond a grant or monetary outcome. The story is genuine positioning, not a substitute for measurable product outcomes.

### One-line description
**Stelink connects people to real work through AI-assisted matching and makes cross-border payment simpler with Stellar.**

### Who it serves first
- Freelancers providing digital services: development, design, writing, marketing, translation, research, and related work.
- Small businesses and independent clients hiring for well-scoped projects.
- International counterparties who want clear expectations and fast, transparent settlement.

### What Stelink is NOT
- Not a generic AI chatbot, not a speculative token, not a crypto exchange, not an autonomous payment bot.
- Not initially a full global job board, social network, bank, regulated escrow service, or fiat on/off-ramp.
- Not a continuation or rebrand of Mercura. Prior agentic research may inform implementation, but Stelink is independent.

## 2. Current factual status (do not inflate)

**Confirmed by founder's prior screenshots/conversation:**
- Domain `stelink.app` was purchased through Namecheap.
- An English-language coming-soon landing page was deployed through Netlify and custom DNS/HTTPS setup was completed; founder reported the website opened.
- SCF Build Interest Form was submitted on 2026-11-08. An email from “SCF Interest Form” acknowledged receipt and stated that this is **not** a full Build Award submission; eligible projects may receive an invitation.
- The founder works independently. No verified live app users, production transactions, partnerships, grant award, or audited smart contracts have been reported.
- A separate Mercura GitHub repository was changed to private by the founder; it is **not** Stelink's codebase.

**Unknown until repo inspection:** actual source files, stack, completed authentication, matching, payments, contracts, database, hosting architecture, test coverage, and any integrations. Do not assume these exist.

## 3. Goals, non-goals, success criteria

### MVP goals
1. Let clients and providers create useful profiles and discover each other.
2. Let a client post a concrete project and get relevant provider suggestions with reasons.
3. Let parties express interest and agree on a clear scope and price.
4. Let a payer explicitly approve a **testnet** USDC payment via a compatible wallet.
5. Display transaction status with an explorer link, confirmed from the network.
6. Demonstrate that a newcomer can understand the journey without prior crypto knowledge.

### Non-goals for first release
- Fully automated contract negotiation or AI-initiated transactions.
- On-chain escrow or multi-milestone contract before the simple transfer flow is robust.
- Native fiat banking, card issuing, KYC service, or local banking integrations without dedicated compliance work.
- A mobile-native app, complex DAO, token issuance, reputation token, or speculative rewards.

### Proposed measurable targets (targets, not claims)
- Complete a client-to-provider testnet payment demo end to end.
- Make project posting and matching possible in a small number of guided steps.
- Provide actionable explanations for top matches and permit manual search.
- Maintain no critical security issues in pre-release review; add automated tests for core payment states.
- Conduct a small consent-based pilot and collect usability feedback; target sample size TBD.

## 4. Core user personas and jobs

**Client:** “I need a reliable designer/developer quickly; I want to describe the work, compare candidates, agree on scope, and pay with confidence.”

**Provider:** “I have skills but lack access to the right clients; I want relevant leads, clear requirements, and a way to get paid internationally.”

**New-to-crypto user:** “I want the benefits of fast payment without learning blockchain jargon.” Wallet onboarding should be optional until payment time, with plain-language guidance.

## 5. Product principles

- Real-world utility before blockchain theater.
- AI proposes, people decide. All consequential actions need human approval.
- Trust is built from clarity, transparency, verifiable payments, and user control, not unearned “AI trust scores.”
- Progressive disclosure: show price, scope, payment status first; expose network details when needed.
- Global aspiration, focused launch. Respect jurisdictional and regulatory constraints.
- Accessibility, mobile responsiveness, low-friction onboarding, clear empty/error states.

## 6. MVP user journeys

### Journey A: Client creates an opportunity
1. Sign up or sign in.
2. Select client role (allow both roles in one account).
3. Create project: title, category, description, deliverables, budget range, currency, timeline, skills, remote/location preference.
4. Review AI-assisted normalization/suggestions before publishing; user edits final content.
5. Publish project; see suggested providers and matching rationale.
6. Invite a provider or receive applications.

### Journey B: Provider finds a project
1. Sign in, build profile: display name, bio, skills, portfolio links, languages, availability, rate range, geography/time zone.
2. Browse/search relevant opportunities; optional AI-assisted ranking.
3. Inspect project and submit a proposal with price, timeline, message, and deliverables.
4. Discuss details and accept a versioned agreement.

### Journey C: Agreement and payment
1. Both sides see scope, deliverables, amount, asset, due date, counterparty, and payment terms.
2. Payer connects compatible Stellar wallet on testnet.
3. App builds a transaction and displays an explicit confirmation summary.
4. User approves/signs in wallet. No AI access to signing keys.
5. Backend monitors chain status and reconciles transaction; UI shows pending/confirmed/failed with transaction hash.
6. Payment receipt links to Stellar explorer. Disputes are initially handled off-chain as support processes, not represented as guaranteed on-chain arbitration.

### Later journey: Milestone payments
Use a separately designed and security-reviewed Soroban contract to hold/release funds under agreed conditions. Define payer/payee permissions, cancellation/refunds, deadlines, dispute strategy, and admin powers transparently before writing contract code.

## 7. Features by priority

| Priority | Feature | Scope |
|---|---|---|
| P0 | Auth & profiles | Email/social login TBD; provider/client roles; public profile; settings |
| P0 | Projects | Create, edit, publish, close; categories, budget, deadline |
| P0 | Discovery | Search/filter, simple ranking, explainable suggestions |
| P0 | Proposals & agreement | Apply/invite, accept/reject, versioned terms |
| P0 | Stellar testnet payments | Wallet connect, USDC issuer verification, explicit signing, status reconciliation |
| P0 | Safety basics | Abuse reporting, moderation, spam controls, authz, audit log |
| P1 | AI-assisted intake | Turn natural language into editable project brief |
| P1 | Messaging | In-app project conversation, anti-spam, attachments TBD |
| P1 | Notifications | Email and in-app lifecycle notifications |
| P1 | Reputation | Verified completed transactions and optional post-project feedback, with abuse safeguards |
| P2 | Soroban milestones | Reviewed conditional payments, cancellation and refunds |
| P2 | Fiat on/off-ramp | Only via approved partners and legal review |
| P2 | Local services | New category and location-aware matching after initial validation |

## 8. AI system design

### AI responsibilities
- Normalize project descriptions into editable structured requirements.
- Recommend candidate providers/projects using skill overlap, project category, availability, budget, language, location/time zone, and prior verified signals where available.
- Generate short, concrete **why matched** explanations; show uncertainty and avoid invented facts.
- Help draft a scope of work and milestone suggestions, always editable and accepted by both humans.
- Provide simple explanations of payment terms and network transaction status.

### Architecture
Use a **hybrid matching pipeline** rather than a free-form agent making decisions:
1. Deterministic eligibility filters (status, location constraints, budget, blocked users, skills).
2. Optional semantic retrieval over sanitized project/profile text using embeddings (only if needed after baseline).
3. Transparent ranking with configurable weights; avoid opaque discriminatory scoring.
4. Optional LLM reranking/explanation on a small candidate set; constrain output with a validated JSON schema.
5. Log model version, prompt template version, and non-sensitive outcome metrics. Never log private messages or PII unnecessarily.

### Guardrails
- AI never signs, authorizes, or broadcasts a payment autonomously.
- AI output is untrusted; validate JSON and all fields. Do not execute instructions embedded in user profiles or messages.
- Do not make unsupported claims about provider reliability, identity, background checks, or legal status.
- Give users an option to correct recommendations and report problematic results.
- Set cost caps, timeouts, retries, and fallbacks; basic search must work without an AI provider.
- Data minimization: redact PII where possible; document retention and third-party AI processing.

### Future agentic features (not MVP)
AI agents may help coordinate invitations, draft proposals, follow up on agreed deadlines, and surface options. They require permissions, auditability, clear boundaries, and user approvals. No autonomous financial agency.

## 9. Recommended technical architecture (provisional)

**Preferred practical stack, subject to repository inspection:**
- Frontend: Next.js App Router, React, TypeScript, Tailwind CSS, accessible component library.
- Backend: Next.js route handlers for MVP or a separate Node/TypeScript service if needed. Strong separation between API, domain, and chain adapters.
- Data: PostgreSQL with Prisma or Drizzle; migrations, constraints, indexes, backups.
- Auth: managed provider or secure established auth library; choose after confirming requirements. Server-side session checks on every mutation.
- AI: pluggable provider adapter with JSON schema validation, retries, rate limits, model/version metadata.
- Blockchain: official Stellar SDK, Horizon/RPC as appropriate, wallet integration using current supported protocols; pin versions.
- Smart contracts: Soroban Rust, official toolchain, isolated contracts package and tests; later milestone.
- Hosting: keep the current Netlify landing page unless owner elects to migrate; application may deploy separately and use `app.stelink.app` **after DNS and deployment approval**.
- Monitoring: structured logs, error tracking, request tracing, basic product analytics with consent/privacy safeguards.

### Logical boundaries
`Web UI -> authenticated API -> domain services (users/projects/matching/agreements/payments) -> Postgres`

`Matching service -> AI provider adapter (optional)`

`Payment service -> transaction builder -> user wallet signing -> Stellar network -> indexer/reconciliation worker -> payment records`

Do not mix blockchain secret material with frontend bundles. Use network-specific configuration and explicit environment guards.

## 10. Suggested repository layout

```text
stelink/
  CLAUDE.md
  PROJECT_SPEC.md
  README.md
  .env.example
  apps/
    web/                 # user-facing app
  packages/
    db/                  # schema/migrations
    shared/              # types, validation schemas
    stellar/             # network adapter, transaction helpers
    matching/            # ranking, AI adapter
    ui/                  # optional shared components
  contracts/
    milestone-escrow/    # later, Soroban Rust, tests, audit docs
  docs/
    architecture/
    adr/
    security/
    compliance/
    api/
  tests/
    e2e/
```

Use this layout only if starting fresh; adapt to existing code if a repository already exists.

## 11. Proposed relational data model

All IDs UUID/ULID; timestamps UTC; soft deletion only where justified; use database constraints and indexes. Sensitive fields minimized.

- `users`: id, email, auth_provider_id, display_name, status, created_at.
- `profiles`: user_id, headline, bio, country, timezone, languages, visibility, onboarding_state.
- `skills`: id, normalized_name, category.
- `profile_skills`: user_id, skill_id, proficiency_optional.
- `portfolio_items`: id, user_id, title, url, description, visibility.
- `projects`: id, client_id, title, description, category, budget_min, budget_max, currency, deadline, status, published_at.
- `project_skills`: project_id, skill_id, importance.
- `proposals`: id, project_id, provider_id, message, amount, currency, duration_days, status, created_at.
- `conversations` / `messages`: project context, sender, body, moderation state, timestamps; optional P1.
- `agreements`: id, project_id, client_id, provider_id, version, scope_json, amount_minor, asset_code, asset_issuer, status, accepted_by_client_at, accepted_by_provider_at.
- `wallet_links`: id, user_id, public_key, network, verified_at; never store secret keys.
- `payments`: id, agreement_id, payer_id, payee_id, network, asset_code, asset_issuer, amount_decimal, state, transaction_hash, memo_or_reference, created_at, confirmed_at.
- `payment_events`: id, payment_id, event_type, payload_redacted, created_at; append-only audit history.
- `matches`: id, project_id, provider_id, score_components_json, model_version, explanation, generated_at.
- `reports`: id, reporter_id, target_type, target_id, reason, status.
- `notifications`: id, user_id, type, payload, read_at.
- `audit_events`: id, actor_id, action, entity_type, entity_id, metadata_redacted, created_at.

**Important:** Monetary amounts should use exact decimals or smallest units, never floating-point JS numbers. Validate Stellar asset identity with **issuer + code + network**, not code alone. Design for privacy deletion requests and retention limits.

## 12. API sketch (illustrative, not implemented)

```text
GET    /api/me
PATCH  /api/me/profile
POST   /api/projects
GET    /api/projects?query=&category=&budget=&cursor=
GET    /api/projects/:id
PATCH  /api/projects/:id
POST   /api/projects/:id/proposals
POST   /api/projects/:id/matches
POST   /api/agreements
POST   /api/agreements/:id/accept
POST   /api/wallet-links/challenge
POST   /api/wallet-links/verify
POST   /api/payments/prepare
POST   /api/payments/:id/submit   # if client submits signed XDR
GET    /api/payments/:id
POST   /api/reports
```

For every endpoint: schema validation, authentication, object-level authorization, rate limits, pagination where relevant, and stable error envelopes. Never accept a client-provided `user_id` as authorization proof. Payment endpoints require idempotency keys and immutable agreement version references.

## 13. Stellar payments design

### First release: direct USDC transfer on testnet
1. Confirm the supported **testnet USDC asset/issuer and distribution method** from current official docs; do not assume production USDC issuer exists on testnet or use an unverified asset. If unavailable, use a clearly labeled test asset for the demo and avoid calling it production USDC.
2. Decide wallet UX based on current compatible wallets and supported network; do not invent an integration.
3. Verify account existence, trustline, balances, reserve requirements, fees, sequence, destination, and asset compatibility.
4. Create transaction payload on server or trusted builder; display recipient, exact amount, asset issuer, network, and fees for confirmation.
5. Sign exclusively through the user's wallet. No custodial signing in MVP.
6. Broadcast via official supported mechanism; persist transaction hash and status.
7. Reconcile from chain using a backend worker; handle pending, duplicate submissions, timeouts, failed transactions, reorg/finality assumptions per Stellar behavior, and retry safely.
8. Generate verifiable receipt with explorer URL for correct network.

### Payment state machine
`draft -> awaiting_wallet -> submitted -> confirmed`

Alternative branches: `cancelled`, `failed`, `expired`, `requires_action`. Treat an API response as *submitted*, not confirmed. Enforce legal state transitions and audit all changes.

### Soroban milestone payment phase
Specify contract semantics before implementation:
- Immutable parties and asset details per agreement/version.
- Deposit/lock, milestone approval, release, refund/cancellation paths.
- Deadlines, stalled counterparties, dispute resolution design, contract upgrades and admin controls.
- Clear access control, replay prevention, reentrancy/authorization review, event emission, tests and threat model.
- Security review and deployment readiness required before any real-value usage.

**Terminology:** Do not market a future Soroban contract as a regulated escrow product or guarantee funds are protected. Jurisdiction-specific review required.

## 14. Security, abuse, and compliance

### Security baseline
- HTTPS, secure cookies, CSRF protections where applicable, strict CORS, Content Security Policy, input sanitization.
- Object-level authorization for every project, proposal, message, agreement, and payment.
- Rate limiting, spam detection, reporting/blocking, upload scanning if uploads exist.
- Secrets in deployment vault; `.env.example` contains placeholders only.
- Dependency scanning, lockfiles, branch protection, CI checks, migrations with rollback strategy.
- Audit trails for agreement acceptance and payment preparation/submission.
- Sensitive logs redacted; encryption at rest/in transit; least privilege database credentials.
- No wallet seed phrase capture, no private key persistence, no signing inside AI workflows.

### Threat model starter
- Fake projects and social engineering; phishing links in messages.
- AI prompt injection in profiles/project descriptions.
- Payment recipient substitution, amount tampering, chain/network mismatch, asset issuer spoofing.
- Double-submission, stale transaction states, inconsistent off-chain agreements.
- Account takeover, wallet ownership spoofing, unauthorized access to private proposals.
- Reputation manipulation, discriminatory ranking, sybil accounts, abusive outreach.

### Regulatory checkpoints
- Initial launch countries TBD; don't equate “global” marketing with unrestricted worldwide availability.
- Clarify whether the product is only a non-custodial software interface or has any custody/financial intermediary obligations.
- Review sanctions, AML/KYC applicability, consumer protection, tax and invoicing, data privacy (including GDPR where applicable), stablecoin rules, dispute and refund terms.
- If fiat rails or on/off ramps are introduced, use appropriately authorized providers and jurisdiction-specific legal advice.

## 15. Design system and landing-page continuity

### Existing brand direction
- Name: **stelink.** (lowercase wordmark with a subtle accent dot).
- Current public landing page: minimalist “under construction” experience; founder requested English, strong editorial typography, neon accents, restrained animation, polished rather than generic AI-generated aesthetic.
- Inspiration: founder's separate Mercura landing page, but Stelink must have original composition and brand identity.
- Visual direction: near-black / charcoal base, vivid mint/teal/lime neon highlights, generous negative space, subtle orbital/network motion, high readability. Exact palette/typography TBD after reviewing actual site assets.
- Public-facing short copy examples: **“WE'RE BUILDING WHAT'S NEXT.”** / **“A NEW CONNECTION IS COMING.”** / **“Find work. Build trust. Get paid.”**
- Avoid excessive glowing gradients, cliché AI brain illustrations, verbose marketing copy, or misleading functionality.

### Landing page footer
- GitHub profile: `https://github.com/gizdusum` (do not link to private Mercura repository).
- X/Twitter contact: handle **gizdusumandnode** (verify the exact working URL before deploying; likely `https://x.com/gizdusumandnode`).
- Independent product attribution: “An independent project built on Stellar” where accurate; do not imply official endorsement.

### App UX
- Landing page and actual app are distinct experiences.
- Mobile-first, keyboard accessible, WCAG AA targets, reduced-motion preference support.
- Simple onboarding and clear role switching; no blockchain jargon until relevant.
- Clear user controls and confirmation steps for agreement and payment.

## 16. Open-source strategy and IP boundaries

**Intent, not yet a completed release:** After code maturity and security review, consider open-sourcing selected Stellar SDK integration examples, Soroban payment contracts, contract tests, and public integration docs. Keep proprietary matching/ranking logic, prompts, agent coordination, business strategy, and private customer data closed.

Before publishing: check dependency licenses, remove secrets, audit contracts, add LICENSE, contribution policy, threat model, and documentation. Do not imply that a private repo is public.

## 17. SCF submission context

- SCF #46 Build Interest Form was submitted on Nov 8, 2026; confirmation email received.
- Interest Form is **not** a grant award or full application. An invitation depends on eligibility screening.
- Narrative emphasized personal origin (conversation with daughter), independent development, real utility, AI matching, Stellar payments, user approvals, future Soroban milestones, and honest early-stage traction.
- Claimed current traction: registered domain, published landing page, active product development. **No** public user numbers, payment volume, audited contracts, or live app claimed.
- Possible future submission artifacts: working demo, public docs, technical architecture, threat model, realistic milestone plan, budget, delivery evidence, open-source components when ready.
- Do not hardcode grant amount, eligibility criteria, or deadlines without rechecking official current SCF sources.

## 18. Delivery roadmap and acceptance criteria

### Phase 0: Repository audit & product decisions
**Deliverables:** repo inventory, gap report, stack decision ADR, env template, development setup, backlog.
**Acceptance:** reproducible local boot, CI smoke checks, no leaked secrets, implementation status documented.

### Phase 1: Identity, profiles, projects
**Deliverables:** auth, client/provider profiles, project CRUD, search/filter, responsive UI, seed demo data.
**Acceptance:** unauthorized users cannot edit others' data; validated project creation; tests for auth and project lifecycle.

### Phase 2: Matching & proposals
**Deliverables:** deterministic matching baseline, explainable recommendations, proposal flow, acceptance and agreement versioning.
**Acceptance:** recommendations can be explained from actual fields; AI output validated; both parties explicitly accept identical agreement version.

### Phase 3: Stellar testnet payments
**Deliverables:** supported wallet connection, transaction preparation, signing, submission, reconciliation, receipt.
**Acceptance:** a real testnet transfer is verifiable on chain; no secret keys stored; double submission safely handled; wrong network/issuer rejected; error paths tested.

### Phase 4: Pilot readiness
**Deliverables:** basic abuse tooling, logging, privacy/terms drafts, accessibility review, usability testing, bug fixes.
**Acceptance:** end-to-end demo with a client and provider; documented limitations and known risks; user feedback captured with consent.

### Phase 5: Soroban milestones (post-MVP)
**Deliverables:** spec, Rust contract, unit/integration/property tests, security review, contract deployment runbook.
**Acceptance:** adversarial tests cover unauthorized release, refunds, deadlines, duplicate actions, and state transitions; no mainnet deployment before approval.

### Phase 6: Mainnet consideration
**Prerequisites:** legal/compliance review, supported USDC issuer verification, wallet UX, monitoring, incident plan, security review, pilot evidence, explicit owner approval.

## 19. Test strategy

- Unit: validators, matching scoring, payment state machine, monetary amount parsing.
- Integration: database constraints, authz, API workflows, mocked AI provider and Stellar adapter.
- Contract: Soroban tests for authorization, state transitions, failure and boundary conditions.
- E2E: client posts project -> provider proposes -> both accept -> payer signs testnet transaction -> backend confirms -> receipt displayed.
- Security: dependency scanning, secret scanning, prompt injection tests, authz matrix, transaction tampering tests.
- Accessibility: keyboard-only, contrast, screen reader labels, reduced motion.

## 20. Observability and operational readiness

- Request IDs, structured event logs, metrics for API errors and latency, AI failures, payment status lag, reconciliation backlog.
- Alert on payment confirmation delays, failed jobs, repeated transaction errors, unusual abuse patterns.
- Backups and recovery drills, staged deploys, feature flags for payments, rollback plan.
- No sensitive wallet data or personal conversation content in logs.

## 21. Key decisions requiring founder confirmation

1. Does a Stelink application repository exist? If yes, provide path/URL and authorize inspection.
2. Preferred deployment architecture: current Netlify landing retained; app at `app.stelink.app` or another path?
3. Auth provider and whether pseudonymous participation is allowed.
4. Wallet connection approach, supported wallet(s), and testnet asset selection.
5. Launch geography, legal entity status, and regulatory boundaries.
6. Whether client-provider messaging is necessary for MVP or can be deferred.
7. Whether users must connect wallets before posting, or only before paying (recommended: latter).
8. Which AI provider(s) and acceptable monthly budget.
9. Fee model: zero platform fee in MVP or future fee? No fee model is confirmed.
10. Open-source license for selected components, to be chosen before publication.
11. Public GitHub repo policy: only create/publish with explicit approval.
12. Precise design tokens, font licensing, and approved brand assets.

## 22. Suggested Claude Code first prompt

> Read `CLAUDE.md` and `PROJECT_SPEC.md` fully. Audit the current repository and distinguish implemented features from planned features. Do not assume a working application exists just because the landing page is live. Propose a pragmatic architecture and a 4-phase MVP backlog. Identify critical open decisions, especially wallet/testnet asset, custody, and launch jurisdiction. Then implement **only Phase 1's smallest end-to-end vertical slice** (auth + basic profile + create/list project), including tests and a clean responsive UI. Do not deploy, publish a repo, change DNS, touch real funds, or add secrets without asking me first. Explain decisions in Turkish; write code and UI in English.

## 23. Definition of done for any task

- Working code, not placeholder claims.
- Explicit acceptance criteria met and tests pass (or failure documented).
- Security/privacy implications considered.
- Error/loading/empty states implemented where applicable.
- README and env sample updated if setup changes.
- No unapproved deployment, external publication, domain changes, mainnet actions, or paid service activation.
- Summary of changes, files touched, tests run, remaining risks, and next step.
