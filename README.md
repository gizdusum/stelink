# Stelink

**Find work. Build trust. Get paid.**

Stelink connects freelancers and small businesses to real work, with clear agreements and USDC settlement on Stellar. It is an independent project built on Stellar and is not affiliated with the Stellar Development Foundation.

> **Status: pre-release.** This repository is early. No payments move through Stelink yet and there is no token.

## What works today

| Area | State |
| --- | --- |
| Accounts (email and password), sessions, sign out | Working, tested |
| Profiles: roles, country, time zone, languages, skills | Working, tested |
| Projects: create, edit, draft, publish, close | Working, tested |
| Discovery: globe view, text search, category filter, shareable project page | Working, tested |
| Proposals and versioned agreements | Not built yet |
| Explainable matching | Not built yet |
| USDC payments on Stellar testnet | Not built yet |
| Soroban milestone payments | Not built yet, needs a security review first |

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
packages/db         Drizzle schema, SQL migrations, database client (Postgres or PGlite)
packages/shared     Validation schemas, money helpers, categories, country list
tests/e2e           Playwright tests for the core user journey
docs/adr            Architecture decisions
docs/security       Threat model notes
```

Rules the code follows:

- Every change to data goes through a domain service in `apps/web/src/server/domain`, which takes the signed-in user's id from the session, never from the request body.
- Money is stored as integer minor units. No floating point.
- Drafts are private: to anyone but the owner they are indistinguishable from a missing project.
- No AI or automated code may sign or send a payment. When payments arrive, the payer signs in their own wallet.

## Licence

Not yet chosen. All rights reserved until a licence is added.
