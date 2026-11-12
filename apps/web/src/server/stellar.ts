import "server-only";
import {
  buildUsdcPayment,
  checkSignedTransaction,
  createHorizon,
  fetchOutcome,
  submitSigned,
} from "@stelink/stellar";
import type { StellarGateway } from "./domain/payments";

const globalState = globalThis as typeof globalThis & { __stelinkStellar?: StellarGateway };

/** The real Stellar testnet gateway. */
export function getStellar(): StellarGateway {
  if (!globalState.__stelinkStellar) {
    const horizon = createHorizon();
    globalState.__stelinkStellar = {
      buildUsdcPayment: (input) => buildUsdcPayment(horizon, input),
      checkSigned: (xdr, hash, signer) => checkSignedTransaction(xdr, hash, signer),
      submit: (tx) => submitSigned(horizon, tx),
      fetchOutcome: (hash) => fetchOutcome(horizon, hash),
    };
  }
  return globalState.__stelinkStellar;
}
