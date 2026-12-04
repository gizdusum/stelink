# Stelink

**Find work. Build trust. Get paid.**

Stelink connects freelancers and small businesses to real work, with clear agreements and USDC settlement on Stellar. It is an independent project built on Stellar and is not affiliated with the Stellar Development Foundation.

> **Status: pre-release, Stellar testnet only.** Payments use test funds with no real value. Nothing runs on mainnet and there is no token.

## Try it

Open https://stelink.app and press **Enter demo**. Connect a testnet wallet from the top bar (a no-install demo wallet or Freighter); the faucet button there gives it test XLM. No sign-up or wallet install is needed: post the sample project, accept a proposal from a demo provider, connect a testnet wallet, sign the payment and verify the transaction on a public explorer. Demo profiles and projects are sample data and are labelled "demo" everywhere.

## What works today

| Area | State |
| --- | --- |
| Accounts (email and password), guest demo sessions, sign out | Working, tested |
| Profiles: roles, city, country, time zone, languages, skills | Working, tested |
| Projects: create, edit, draft, publish, close | Working, tested |
| Discovery: zoomable globe and plain-language search ("developer jobs in Los Angeles") that flies to the city and marks results, without leaving the page | Working, tested |
| Explainable matching (deterministic, every point listed) | Working, tested |
| Proposals and agreements accepted by both sides | Working, tested |
| USDC payments on Stellar testnet, signed by the payer, confirmed from the ledger | Working, tested against testnet |
| Payout wallet linking by signed ownership proof, USDC trustline setup | Working with the demo wallet; Freighter path not yet verified in a real browser extension |
| Wallet gate: posting, proposing and agreeing require a connected wallet, test XLM from the faucet and a signed ownership proof | Working, tested |
| Public testnet ledger at `/ledger`: every settled payment and every recorded agreement fingerprint, with explorer links | Working, tested |
| Agreement fingerprints in a Soroban contract, checkable by both parties against the ledger | Working, tested against testnet |
| Reflector oracle: market check at payment review, agreement value in the viewer's currency | Working, tested against testnet |
| Messaging, email verification, reputation | Not built yet |
| Soroban milestone payments | Not built yet, needs a security review first |
| Mainnet | Not started, needs legal and security review |

How a payment works: the server builds the transaction (a direct USDC payment, or a strict-receive path payment from XLM when the payer holds no USDC), the payer reviews and signs it in their own wallet, the server checks the signed transaction is byte-for-byte the one it prepared, submits it, and only marks the agreement paid after reading the result back from Horizon. Stelink never holds keys and never signs or starts a payment.

## Stellar tools used

| Tool | What Stelink does with it |
| --- | --- |
| Stellar SDK + Horizon | Builds USDC payments and XLM→USDC strict-receive path payments, submits them, reads the result back from the ledger |
| Soroban smart contract (`contracts/agreement-registry`) | A write-once registry of agreement fingerprints. When both sides accept, Stelink records the SHA-256 of the terms; either party can re-read it and compare |
| Soroban RPC | Simulated reads of the registry and the oracles; the registry write is prepared, signed and confirmed through RPC |
| [Reflector](https://reflector.network) oracles | Market feed (XLM, USDC in USD) for a market check on every payment review; FX feed to show the agreement in the viewer's currency (EUR, GBP, MXN, BRL, ARS, CAD, CHF, THB) |
| Freighter | Browser wallet for signing payments and the wallet ownership proof |
| Friendbot | Funds new testnet wallets; required before anyone can post, propose or agree |

Testnet deployments:

- Agreement registry contract: [`CAEBKWKWMMWO4A44SQ27JH2VKEFQ5WSRS6X3GZ3QMY6OL6LOCYWJCMPY`](https://stellar.expert/explorer/testnet/contract/CAEBKWKWMMWO4A44SQ27JH2VKEFQ5WSRS6X3GZ3QMY6OL6LOCYWJCMPY) (wasm SHA-256 `7760b5f4…a0d1`, no admin, holds no funds)
- Reflector market oracle: `CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63`; FX oracle: `CCSSOHTBL3LEWUCBBEB5NJFC2OKFRC74OWEIJIZLRJBGAAU4VMU5NV4W`

### How an agreement fingerprint works

1. Both sides accept the same version of the terms.
2. Stelink writes the terms as fixed plain text (`stelink-agreement/v1`, one field per line, the scope as its own SHA-256) and hashes it.
3. A Stelink testnet account calls `record(recorder, agreement_id, terms_hash)` on the registry. The contract refuses a second write for the same id, and records live under the recorder's address, so nobody can write in Stelink's name.
4. In the workspace, **Check against the ledger** reads the record back and compares it with the terms Stelink holds now. The exact text is shown, so anyone can hash it themselves.

The fingerprint proves the terms existed unchanged from that ledger on. It is written by Stelink, not signed by each party on-chain, and it is not escrow: no funds are held.

`PROJECT_SPEC.md` is the product brief. It describes the plan, not what exists.

## Run it locally

Requires Node 22+ and pnpm 10.

```bash
pnpm install
pnpm dev
```

Open http://localhost:3000. Nothing else is needed: without `DATABASE_URL` the app uses an embedded Postgres (PGlite) stored in `apps/web/.data`, creates its tables on first start and generates a development-only session secret there. Delete that folder to start fresh.

To use a real Postgres, copy `.env.example` to `apps/web/.env.local`, set `DATABASE_URL` and `BETTER_AUTH_SECRET`, then run `pnpm db:migrate`.

## Checks

```bash
pnpm check        # lint, typecheck, unit and integration tests
pnpm test:e2e     # builds the app and runs the browser tests against it
```

## Layout

```text
apps/web            Next.js app: landing page, console, server actions, domain services
contracts           Soroban contract: agreement registry (Rust, soroban-sdk 30)
packages/db         Drizzle schema, SQL migrations, database client (Postgres or PGlite)
packages/shared     Validation schemas, money helpers, categories, cities, plain-language search
packages/stellar    Stellar payments, Soroban reads and writes, Reflector, deploy scripts
tests/e2e           Playwright tests for the core user journey
docs/adr            Architecture decisions
docs/security       Threat model notes
```

Rules the code follows:

- Every change to data goes through a domain service in `apps/web/src/server/domain`, which takes the signed-in user's id from the session, never from the request body.
- Money is stored as integer minor units. No floating point.
- Drafts are private: to anyone but the owner they are indistinguishable from a missing project.
- No AI or automated code may sign or send a payment. The payer signs in their own wallet. The only transaction Stelink signs itself is the registry write, which moves no funds.

## Licence

Not yet chosen. All rights reserved until a licence is added.
