import Link from "next/link";

export function Nav({ signedIn }: { signedIn: boolean }) {
  return (
    <header className="lp-nav">
      <Link href="/" className="wordmark lp-brand" aria-label="Stelink home">
        stelink<span className="dot">.</span>
      </Link>
      <nav className="lp-nav-links" aria-label="Main">
        <Link href="/#how" className="lp-nav-text">
          How it works
        </Link>
        <Link href="/#stellar" className="lp-nav-text">
          Why Stellar
        </Link>
        <Link href="/#status" className="lp-nav-text">
          Status
        </Link>
        {signedIn ? (
          <Link href="/console" className="btn btn-primary btn-sm">
            Open console
          </Link>
        ) : (
          <>
            <Link href="/sign-in" className="lp-nav-signin">
              Sign in
            </Link>
            <Link href="/sign-up" className="btn btn-primary btn-sm">
              Create account
            </Link>
          </>
        )}
      </nav>
    </header>
  );
}
