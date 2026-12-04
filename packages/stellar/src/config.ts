// Network constants. This file has no imports so client code can use it
// without bundling the Stellar SDK.

export type StellarNetwork = {
  id: "testnet";
  label: string;
  passphrase: string;
  horizonUrl: string;
  rpcUrl: string;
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
  rpcUrl: "https://soroban-testnet.stellar.org",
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
  contract: (id: string) => `https://stellar.expert/explorer/testnet/contract/${id}`,
};

/**
 * Reflector price oracles on testnet (SEP-40 interface, 14 decimals, 5-minute
 * resolution). Source: developers.stellar.org/docs/data/oracles/oracle-providers.
 * `markets` quotes crypto assets in USD from external exchanges; `fx` quotes
 * fiat currencies in USD.
 */
export const REFLECTOR = {
  markets: "CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63",
  fx: "CCSSOHTBL3LEWUCBBEB5NJFC2OKFRC74OWEIJIZLRJBGAAU4VMU5NV4W",
  /** Fiat currencies the fx feed publishes. */
  fxCurrencies: ["EUR", "GBP", "CHF", "CAD", "MXN", "ARS", "BRL", "THB"] as const,
  site: "https://reflector.network",
};

/**
 * Stelink's agreement registry (contracts/agreement-registry), deployed to
 * testnet. It has no admin and holds no funds. Override with
 * STELINK_REGISTRY_CONTRACT after a testnet reset and a fresh deploy.
 */
export const DEFAULT_REGISTRY_CONTRACT = "CAEBKWKWMMWO4A44SQ27JH2VKEFQ5WSRS6X3GZ3QMY6OL6LOCYWJCMPY";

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
