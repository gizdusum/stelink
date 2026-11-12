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
