"use client";

import { OPEN_WALLET_EVENT } from "./WalletChip";

/** Shown wherever an action is locked until a verified, funded wallet is connected. */
export function WalletGate({ what }: { what: string }) {
  return (
    <div className="wallet-gate" role="note">
      <b>Connect a Stellar testnet wallet {what}</b>
      <p>
        Three short steps: connect a wallet, get test XLM from the faucet, and sign once to prove the wallet is yours. It
        works the same way it would on mainnet, with test funds.
      </p>
      <button type="button" className="btn btn-primary btn-block" onClick={() => window.dispatchEvent(new Event(OPEN_WALLET_EVENT))}>
        Connect testnet wallet
      </button>
    </div>
  );
}
