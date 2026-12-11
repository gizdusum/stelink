"use client";

import { OPEN_WALLET_EVENT } from "./WalletChip";

/** Shown wherever an action is locked until a verified, funded wallet is connected. */
export function WalletGate({ what }: { what: string }) {
  return (
    <div className="wallet-gate" role="note">
      <b>Connect a Stellar testnet wallet {what}</b>
      <p>
        The quickest way is a passkey wallet: Face ID, Touch ID or your phone, no extension and no seed phrase. Confirm
        once to prove it is yours. Freighter and a demo wallet work too. Everything runs on testnet, with test funds.
      </p>
      <button type="button" className="btn btn-primary btn-block" onClick={() => window.dispatchEvent(new Event(OPEN_WALLET_EVENT))}>
        Connect testnet wallet
      </button>
    </div>
  );
}
