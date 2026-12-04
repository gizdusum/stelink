# Agreement registry (Soroban)

A write-once registry of agreement fingerprints.

- `record(recorder, agreement_id, terms_hash)` stores a SHA-256 under the recorder's address. The recorder must sign. A second write for the same id fails with `AlreadyRecorded` (contract error 1).
- `get(recorder, agreement_id)` returns `{ terms_hash, recorded_at, ledger }` or nothing.
- `verify(recorder, agreement_id, terms_hash)` returns whether the stored fingerprint matches.
- Each write emits a `Recorded` event with the recorder and id as topics.

There is no admin, no upgrade path and no token handling. Records are kept for about a year and can be extended.

## Test

```bash
cargo test
```

## Build and deploy

With the Stellar CLI:

```bash
stellar contract build
pnpm --filter @stelink/stellar deploy-registry target/wasm32v1-none/release/stelink_agreement_registry.wasm
```

The deploy script funds a throwaway account with Friendbot, uploads the wasm, creates the contract and prints its id. Set that id as `STELINK_REGISTRY_CONTRACT`, or update `DEFAULT_REGISTRY_CONTRACT` in `packages/stellar/src/config.ts`.

Testnet: `CAEBKWKWMMWO4A44SQ27JH2VKEFQ5WSRS6X3GZ3QMY6OL6LOCYWJCMPY`.
