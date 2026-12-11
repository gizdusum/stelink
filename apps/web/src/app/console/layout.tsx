import { FAUCETS } from "@stelink/stellar/config";
import Link from "next/link";
import { signOutAction } from "@/app/actions/auth";
import { WalletChip } from "@/components/console/WalletChip";
import { getDb } from "@/server/db";
import { getVerifiedWallet } from "@/server/domain/wallets";
import { requireViewer } from "@/server/session";

export default async function ConsoleLayout({ children }: { children: React.ReactNode }) {
  const viewer = await requireViewer("/console");
  const verifiedKey = await getVerifiedWallet(await getDb(), viewer.id);
  return (
    <div className="ck-app">
      <header className="ck-topbar">
        <Link href="/console" className="wordmark ck-brand" aria-label="Stelink console">
          stelink<span className="dot">.</span>
        </Link>
        <nav className="ck-nav" aria-label="Console">
          <Link href="/console">Discover</Link>
          <Link href="/console?mode=hire">My projects</Link>
          <Link href="/console/profile">Profile</Link>
        </nav>
        <div className="ck-account">
          <WalletChip verifiedKey={verifiedKey} userLabel={viewer.isGuest ? "Stelink demo guest" : viewer.name || "Stelink user"} />
          <span className="ck-email" title={viewer.isGuest ? "Demo session" : viewer.email}>
            {viewer.isGuest ? "Demo guest" : viewer.email}
          </span>
          {viewer.isGuest && (
            <Link href="/sign-up" className="btn btn-ghost btn-sm ck-upgrade">
              Create account
            </Link>
          )}
          <form action={signOutAction}>
            <button type="submit" className="btn btn-danger btn-sm">
              {viewer.isGuest ? "Exit demo" : "Sign out"}
            </button>
          </form>
        </div>
      </header>
      <div className="ck-testnet" role="note">
        <span className="ck-testnet-tag">
          <span className="pulse" aria-hidden="true" /> Stellar Testnet
        </span>
        <span className="ck-testnet-text">Test funds only. Nothing here has real value.</span>
        <nav aria-label="Testnet tools">
          <a href={FAUCETS.friendbotLab} target="_blank" rel="noreferrer noopener">
            Get test XLM (Friendbot) ↗
          </a>
          <a href={FAUCETS.circleUsdc} target="_blank" rel="noreferrer noopener">
            Get test USDC ↗
          </a>
          <a href={FAUCETS.freighter} target="_blank" rel="noreferrer noopener">
            Freighter wallet ↗
          </a>
        </nav>
      </div>
      <main id="main" className="ck-main">
        {children}
      </main>
    </div>
  );
}
