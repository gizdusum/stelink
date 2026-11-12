import Link from "next/link";
import { signOutAction } from "@/app/actions/auth";
import { requireViewer } from "@/server/session";

export default async function ConsoleLayout({ children }: { children: React.ReactNode }) {
  const viewer = await requireViewer("/console");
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
          <span className="chip ck-prerelease" title="Stelink is pre-release software. No payments move yet.">
            Pre-release
          </span>
          <span className="ck-email" title={viewer.email}>
            {viewer.email}
          </span>
          <form action={signOutAction}>
            <button type="submit" className="btn btn-danger btn-sm">
              Sign out
            </button>
          </form>
        </div>
      </header>
      <main id="main" className="ck-main">
        {children}
      </main>
    </div>
  );
}
