// Market prices from the Reflector oracles on Stellar, used to show what a
// payment is worth outside the testnet and what an amount means in the
// viewer's own currency. Prices are information only; they never change what
// is paid.

export type OracleQuote = { usd: number; at: Date };
export type OracleGateway = {
  /** USD per unit of a crypto asset (XLM, USDC) from Reflector's market feed. */
  market(symbol: string): Promise<OracleQuote | null>;
  /** USD per unit of a fiat currency from Reflector's FX feed. */
  fx(currency: string): Promise<OracleQuote | null>;
};

/** Currencies the Reflector FX feed publishes, by the countries that use them. */
const COUNTRY_CURRENCY: Record<string, string> = {
  MX: "MXN",
  AR: "ARS",
  BR: "BRL",
  GB: "GBP",
  CH: "CHF",
  CA: "CAD",
  TH: "THB",
};
const EURO = new Set(["AT", "BE", "HR", "CY", "EE", "FI", "FR", "DE", "GR", "IE", "IT", "LV", "LT", "LU", "MT", "NL", "PT", "SK", "SI", "ES"]);

export function currencyForCountry(country: string | null | undefined): string | null {
  if (!country) return null;
  const code = country.toUpperCase();
  if (EURO.has(code)) return "EUR";
  return COUNTRY_CURRENCY[code] ?? null;
}

export type LocalValue = { currency: string; amount: number; at: string };

/** A USD-denominated amount in the viewer's currency, when Reflector publishes it. */
export async function localValue(oracle: OracleGateway, usd: number, country: string | null | undefined): Promise<LocalValue | null> {
  const currency = currencyForCountry(country);
  if (!currency || !(usd > 0)) return null;
  const quote = await oracle.fx(currency).catch(() => null);
  if (!quote || !(quote.usd > 0)) return null;
  return { currency, amount: usd / quote.usd, at: quote.at.toISOString() };
}

export type MarketCheck = {
  /** USD value of what the provider receives, at the market USDC price. */
  receivedUsd: number;
  /** USD value of the most the payer can spend, at the market XLM price. Null for a direct USDC payment. */
  maxSpendUsd: number | null;
  /** How much more the payer may spend than the provider receives, in percent of the received value. */
  premiumPct: number | null;
  xlmUsd: number | null;
  usdcUsd: number;
  at: string;
};

/**
 * Compares a payment with real market prices. On testnet the order books are
 * not real markets, so a large premium is expected and is only reported.
 */
export async function marketCheck(oracle: OracleGateway, amountUsdc: number, sendMaxXlm: number | null): Promise<MarketCheck | null> {
  const [usdc, xlm] = await Promise.all([oracle.market("USDC").catch(() => null), sendMaxXlm ? oracle.market("XLM").catch(() => null) : null]);
  if (!usdc) return null;
  const receivedUsd = amountUsdc * usdc.usd;
  const maxSpendUsd = sendMaxXlm && xlm ? sendMaxXlm * xlm.usd : null;
  const premiumPct = maxSpendUsd !== null && receivedUsd > 0 ? ((maxSpendUsd - receivedUsd) / receivedUsd) * 100 : null;
  const latest = xlm && xlm.at > usdc.at ? xlm.at : usdc.at;
  return { receivedUsd, maxSpendUsd, premiumPct, xlmUsd: xlm?.usd ?? null, usdcUsd: usdc.usd, at: latest.toISOString() };
}
