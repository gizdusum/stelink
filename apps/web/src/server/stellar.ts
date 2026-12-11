import "server-only";
import {
  buildUsdcPayment,
  checkSignedEntry,
  checkSignedTransaction,
  contractUsdcBalance,
  createHorizon,
  fetchOutcome,
  getAccountSummary,
  isApprovedWallet,
  isContractId,
  ownershipFunc,
  requestWalletAuth,
  SmartAccountError,
  submitSigned,
  transferFunc,
  usdcContractId,
  verifyByEnforcedSimulation,
} from "@stelink/stellar";
import { amountToStroops } from "@stelink/stellar/amounts";
import type { StellarGateway, WalletPaymentGateway } from "./domain/payments";
import type { PasskeyGateway } from "./domain/wallets";
import { getSponsor } from "./sponsor";

const globalState = globalThis as typeof globalThis & { __stelinkStellar?: StellarGateway; __stelinkPasskeys?: PasskeyGateway | null };

function walletPayments(): WalletPaymentGateway | undefined {
  const sponsor = getSponsor();
  if (!sponsor) return undefined;
  const horizon = createHorizon();
  const server = sponsor.rpc;
  return {
    usdcBalance: (wallet) => contractUsdcBalance(server, wallet),
    async canReceiveUsdc(payee) {
      if (isContractId(payee)) return true;
      const summary = await getAccountSummary(horizon, payee);
      return summary.exists && summary.hasUsdcTrustline;
    },
    requestTransfer: (wallet, payee, amount) => requestWalletAuth(server, wallet, transferFunc(usdcContractId(), wallet, payee, amountToStroops(amount))),
    async sponsor(issued, signedEntry, wallet) {
      const signed = checkSignedEntry(issued, signedEntry, wallet);
      // The function goes across as base64 so the Stellar package reads it with its own SDK copy.
      const tx = await sponsor.sponsor(issued.func, [signed.toXdr("base64")]);
      return {
        hash: Buffer.from(tx.hash()).toString("hex"),
        async send() {
          try {
            const sent = await sponsor.send(tx, 25_000);
            // Settlement is read back from the ledger either way; a failed call is recorded by reconciliation.
            return { status: "accepted", hash: sent.hash } as const;
          } catch (error) {
            if (error instanceof SmartAccountError) return { status: "rejected", codes: "tx_rejected" } as const;
            return { status: "unknown", detail: String((error as Error).message).slice(0, 120) } as const;
          }
        },
      };
    },
  };
}

/** The real Stellar testnet gateway. */
export function getStellar(): StellarGateway {
  if (!globalState.__stelinkStellar) {
    const horizon = createHorizon();
    globalState.__stelinkStellar = {
      buildUsdcPayment: (input) => buildUsdcPayment(horizon, input),
      checkSigned: (signed, hash, signer) => checkSignedTransaction(signed, hash, signer),
      submit: (tx) => submitSigned(horizon, tx),
      fetchOutcome: (hash) => fetchOutcome(horizon, hash),
      wallets: walletPayments(),
    };
  }
  return globalState.__stelinkStellar;
}

/** Network checks for linking a passkey wallet; null when the sponsor is off. */
export function getPasskeys(): PasskeyGateway | null {
  if (globalState.__stelinkPasskeys === undefined) {
    const sponsor = getSponsor();
    const server = sponsor?.rpc;
    globalState.__stelinkPasskeys = server
      ? {
          isApprovedWallet: (contractId) => isApprovedWallet(server, contractId),
          issueChallenge: (contractId) => requestWalletAuth(server, contractId, ownershipFunc(contractId)),
          async verify(issued, signedEntry, contractId) {
            const signed = checkSignedEntry(issued, signedEntry, contractId);
            return verifyByEnforcedSimulation(server, issued.func, signed.toXdr("base64"));
          },
        }
      : null;
  }
  return globalState.__stelinkPasskeys;
}
