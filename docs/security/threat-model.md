# Threat model notes

This is a working list, not a completed review. It covers what exists today.

| Threat | Current handling | Gap |
| --- | --- | --- |
| Editing or closing someone else's project | Ownership checked in the domain service; covered by integration and browser tests | None known |
| Discovering private drafts by guessing ids | Drafts return "not found" to anyone but the owner, including on mutation attempts | None known |
| Forged user id in a request | The actor id always comes from the server session | None known |
| SQL injection | Parameterised queries through Drizzle; ids validated as UUIDs; LIKE wildcards escaped | None known |
| Cross-site request forgery | Mutations are server actions (origin-checked) or Better Auth endpoints | None known |
| Stored cross-site scripting | All user text is rendered as text by React; no HTML rendering of user content | Add a Content Security Policy |
| Open redirect after sign-in | Only same-site relative paths are accepted | None known |
| Credential stuffing | Better Auth rate limits auth endpoints in production | Needs a shared store when running more than one instance |
| Fake projects and spam | Not handled | Reporting, moderation and posting limits are not built |
| Account takeover by email | Not handled | Email verification and password reset are not built |

Payments, wallets and smart contracts are not implemented, so their threats (recipient substitution, issuer spoofing, double submission) are not yet addressed in code. They must be covered before any payment feature ships, on testnet first.

## Payments and demo mode (added with the second slice)

- **Tampered transaction.** The payer could sign something other than what was shown. The server compares the signed envelope's hash with the one it prepared and checks the payer's signature before submitting; anything else is rejected.
- **Fake "paid" state.** Only a successful transaction read back from Horizon, matching destination, asset, issuer, amount and memo, marks an agreement paid. Client callbacks are ignored as proof.
- **Double payment.** One live payment per agreement (unique index) and a unique transaction hash; preparing again replaces an unsigned request.
- **Wrong payee.** A provider's payout address is only accepted after they sign an ownership challenge (never submitted to the network). Demo providers share one fixed testnet account whose secret was discarded.
- **Demo wallet.** Its secret lives in the visitor's browser storage. It is safe only because testnet funds are worthless; it must not exist on mainnet. XSS would expose it, another reason it stays testnet-only.
- **Guest abuse.** Guest projects are sandboxed from public listings. Still open: rate limiting on demo entry and Friendbot use, and cleanup of old guest data.
- **Open items:** email verification, rate limiting, managed Postgres with backups, CSP headers, a security review before any mainnet step.

## Soroban registry and oracle (added with the hackathon slice)

- **Forged records.** Records are namespaced by the recorder address and require its signature, so nobody can write a record that appears to come from Stelink. Records are write-once.
- **Recorder key.** A testnet key on the server, used only for registry writes, holding only Friendbot XLM. Loss means someone could write records in Stelink's namespace for agreement ids that are not yet recorded; it cannot move user funds. Rotate by setting a new key; old records stay verifiable under the old address.
- **Privacy.** Only fingerprints go on-chain. User ids appear only inside the hashed text, which stays with the two parties.
- **Oracle trust.** Reflector prices are shown, never used to compute what is paid. A stale or missing price hides the market row.

## Passkey wallets and fee sponsoring (added during Build Your Bridge, December 2026)

Passkey wallets are OpenZeppelin smart accounts (stellar-accounts v0.8.0 build `c514d35e…`) driven by Stellar's Smart Account Kit. Each wallet's only signer is a WebAuthn passkey on the user's device, verified on-chain by the WebAuthn verifier contract `CC7EKIHQ…OM3F`. Stelink runs a testnet **sponsor** account that pays network fees so these wallets need no XLM.

- **Sponsor used as a free relayer.** `/api/passkey/relay` accepts only a wallet deployment: approved account code, the kit's shared deployer as salt source, a salt equal to the hash of the passkey's credential id, exactly one passkey signer on the approved verifier, no policies, and one authorization matching the deployment byte for byte. Anything else is refused before anything is signed. Signed-in users only, same-origin only, 3 wallets per user and 10 per IP per hour, and every sponsored call must simulate below 0.1 XLM in resource fees.
- **Sponsor used to move someone's funds.** It cannot: transfers are authorized by the wallet's own `__check_auth`, which verifies the passkey signature over the exact call. Stelink only wraps the signed authorization and pays the fee. Payments are sponsored only through the payment flow, which issues the authorization for the exact agreement (wallet, payee, amount) and checks that the signed copy has the same wallet, nonce and invocation, a signature, and an expiry within about an hour.
- **Sponsoring a wallet that is not the payer's.** A payment is only sponsored from the wallet the signed-in user has verified as theirs.
- **Ownership proof.** Verifying a passkey wallet asks the passkey to sign an authorization for a zero USDC transfer from the wallet to itself, with a nonce from simulation. The server checks it is the issued entry and then runs the wallet's own signature check in a simulation; it is never submitted, and if anyone did submit it, it would move nothing.
- **Fake "paid" state.** A sponsored payment is marked paid only when Horizon shows the transaction succeeded and a USDC transfer from the payer's wallet itself to the payee for the exact amount. A transfer from the sponsor or anyone else does not count.
- **Faucet abuse.** 25 test USDC once per verified wallet, at most 2 per user and 10 per IP per day and 200 a day in total. Test USDC has no value.
- **Sponsor key.** A testnet key on the server holding Friendbot XLM and test USDC. Loss means someone could spend that test balance; it is never a signer on a user wallet. Rotate with `STELINK_SPONSOR_SECRET`; `STELINK_SPONSOR=off` switches the feature off.
- **Unaudited software.** The Smart Account Kit and the deployed smart-account build are not covered by an independent audit of this integration (see the kit's own notice). That is acceptable on testnet only.
- **Open items:** a passkey payee can only be paid from a passkey wallet for now (classic wallets would need a Soroban transfer path); recovery if a passkey is lost (a second signer or a recovery rule); a shared rate-limit store for more than one instance.
