// Network constants. This file has no imports so client code can use it
// without bundling the Stellar SDK.

export type StellarNetwork = {
  id: "testnet";
  label: string;
  passphrase: string;
  horizonUrl: string;
  friendbotUrl: string;
  usdc: { code: "USDC"; issuer: string };
};

/**
 * Stellar testnet. USDC here is Circle's testnet issuer (home domain
 * centre.io); it has no monetary value.
 */
export const TESTNET: StellarNetwork = {
  id: "testnet",
  label: "Stellar Testnet",
  passphrase: "Test SDF Network ; September 2015",
  horizonUrl: "https://horizon-testnet.stellar.org",
  friendbotUrl: "https://friendbot.stellar.org",
  usdc: { code: "USDC", issuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5" },
};

/**
 * Testnet account that receives payments made to demo providers. It was
 * created with scripts/setup-demo-payee.ts and its secret key was discarded.
 * After a testnet reset, run that script again and set STELINK_DEMO_PAYEE.
 */
export const DEFAULT_DEMO_PAYEE = "GAWUCVUM6YJ4QXXM7SSIXG2HY3VUJBPXTUGW4YHJSUPYQOJ7VDOIFQRY";

export const EXPLORER = {
  tx: (hash: string) => `https://stellar.expert/explorer/testnet/tx/${hash}`,
  account: (publicKey: string) => `https://stellar.expert/explorer/testnet/account/${publicKey}`,
};

export const FAUCETS = {
  friendbotLab: "https://lab.stellar.org/account/fund?$=network$id=testnet&label=Testnet&horizonUrl=https:////horizon-testnet.stellar.org&rpcUrl=https:////soroban-testnet.stellar.org&passphrase=Test%20SDF%20Network%20/;%20September%202015;;",
  circleUsdc: "https://faucet.circle.com",
  freighter: "https://www.freighter.app",
};

/** Extra XLM allowed on top of the quoted price when paying through the DEX. */
export const PATH_SLIPPAGE_BPS = 200;
/** How long a prepared transaction stays valid. */
export const TX_TIMEOUT_SECONDS = 300;
/** XLM kept back for the account reserve and fees when checking affordability. */
export const XLM_RESERVE_BUFFER = "3";
