import "server-only";
import { createRpc, reflectorPrice } from "@stelink/stellar";
import type { OracleGateway, OracleQuote } from "./domain/oracle";

// Reflector reads are simulations against Soroban RPC: free, but not instant.
// Answers are kept for a minute; the oracle itself updates every five.

const TTL_MS = 60_000;
const state = globalThis as typeof globalThis & {
  __stelinkPrices?: { oracle: OracleGateway; cache: Map<string, { at: number; value: Promise<OracleQuote | null> }> };
};

function cached(key: string, load: () => Promise<OracleQuote | null>): Promise<OracleQuote | null> {
  const cache = state.__stelinkPrices!.cache;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  const value = load().catch((error) => {
    console.error(`Reflector ${key} failed:`, error instanceof Error ? error.message : error);
    cache.delete(key);
    return null;
  });
  cache.set(key, { at: Date.now(), value });
  return value;
}

export function getOracle(): OracleGateway {
  if (!state.__stelinkPrices) {
    const server = createRpc();
    const read = async (feed: "markets" | "fx", symbol: string): Promise<OracleQuote | null> => {
      const price = await reflectorPrice(server, feed, symbol);
      return price ? { usd: Number(price.usd), at: price.at } : null;
    };
    state.__stelinkPrices = {
      cache: new Map(),
      oracle: {
        market: (symbol) => cached(`markets:${symbol}`, () => read("markets", symbol)),
        fx: (currency) => cached(`fx:${currency}`, () => read("fx", currency)),
      },
    };
  }
  return state.__stelinkPrices.oracle;
}
