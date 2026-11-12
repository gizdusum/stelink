# Stelink: Claude Code Project Instructions

Read `PROJECT_SPEC.md` completely before making architecture or product decisions. This is the authoritative product brief, but **not** evidence that any implementation exists.

## Mission
Build Stelink, an independent, Stellar-native opportunity and trusted-payments product connecting freelancers and small businesses through AI-assisted discovery, explicit human-approved agreements, and USDC settlement. Make it useful to non-crypto users. No proprietary token.

## First action in an existing repository
1. Inspect the repository tree, package manifests, lockfiles, tests, deployment configuration, git status, and README. Do not overwrite or delete existing work.
2. Report what is implemented vs. what is only proposed. In particular, do not confuse the live `stelink.app` **coming-soon landing page** with a working application.
3. Present a short implementation plan for the next vertical slice, then implement it incrementally with tests.
4. If there is no repository yet, propose a scaffold based on the preferred stack in `PROJECT_SPEC.md` and ask before making consequential choices (custody model, wallet provider, payment issuer, compliance geography, mainnet launch).

## Non-negotiable constraints
- No false claims of users, transaction volume, partnerships, security audits, grant awards, or production readiness.
- No automatic AI-initiated transfers. Every on-chain payment requires an explicit, informed human confirmation in the signing wallet.
- Never ask for or store user seed phrases, private keys, or wallet recovery phrases. Never commit secrets.
- Treat AI output and all user-generated content as untrusted. Validate inputs, enforce authorization, and prevent prompt injection.
- Start with testnet. Do not deploy to mainnet or move real money without explicit owner approval and a documented readiness checklist.
- Avoid claiming escrow is safe or legally regulated without security and legal review. Soroban milestone contracts are a later phase.
- Avoid promising open-source release of proprietary AI logic. Plan to publish reviewed Stellar integration examples and Soroban contracts when ready.
- No separate Stelink token.
- Brand is **Stelink** (`stelink.app`), independent of Stellar Development Foundation. Use accurate “Built on Stellar” wording, not official affiliation claims.
- Preserve the existing landing page aesthetic: bold, minimal, high-contrast, restrained neon motion. Site is English-first.
- Never copy Mercura code, designs, or content without inspecting licensing/ownership and receiving explicit approval. Mercura is a separate, private project.

## Engineering preferences
- TypeScript end to end where practical; strict types, schema validation, small auditable modules.
- Prioritize a narrow working user journey over broad mock features.
- Use server-side secrets only, least privilege, audit logging, rate limiting, and idempotency for payments.
- Separate on-chain state from off-chain application state; reconcile via Horizon/RPC and never treat a client callback as settlement proof.
- For every feature: tests, error states, accessibility, loading states, and basic observability.
- Never invent SDK methods or contract behavior; verify current official Stellar/Soroban documentation and pinned package versions.

## Suggested first MVP slice
A user signs in, creates a service profile, posts a project, receives explainable AI-assisted candidate suggestions, agrees on a simple scope, connects a Stellar testnet wallet, approves a USDC testnet payment, and sees a verifiable transaction status. Build in milestones, beginning with profiles and opportunities, then matching, agreements, then payments.

## Expected response style
Explain decisions in concise Turkish to the project owner; keep product UI, code identifiers, technical documentation, and public-facing copy in English unless requested otherwise. Flag assumptions and blockers. Do not fabricate completed work.
