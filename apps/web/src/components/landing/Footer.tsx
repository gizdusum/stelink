import Link from "next/link";

export function Footer() {
  return (
    <footer className="lp-footer">
      <div className="lp-footer-inner">
        <div>
          <span className="wordmark lp-footer-brand">
            stelink<span className="dot">.</span>
          </span>
          <p>An independent project built on Stellar. Not affiliated with or endorsed by the Stellar Development Foundation.</p>
        </div>
        <nav aria-label="Footer">
          <Link href="/#how">How it works</Link>
          <Link href="/#stellar">Why Stellar</Link>
          <Link href="/#status">Status</Link>
          <a href="https://x.com/gizdusumandnode" rel="noreferrer noopener" target="_blank">
            X / @gizdusumandnode
          </a>
        </nav>
      </div>
      <p className="lp-footer-fine">Built by Gizdusum · Pre-release software · No real funds move through Stelink today.</p>
    </footer>
  );
}
