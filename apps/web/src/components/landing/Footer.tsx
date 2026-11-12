import Link from "next/link";

export function Footer() {
  return (
    <footer className="lp-footer">
      <div className="lp-footer-inner">
        <Link href="/" className="wordmark lp-footer-brand" aria-label="Stelink home">
          stelink<span className="dot">.</span>
        </Link>
        <a
          href="https://x.com/gizdusumandnode"
          rel="noreferrer noopener"
          target="_blank"
          className="lp-footer-x"
          aria-label="gizdusumandnode on X"
        >
          <span aria-hidden="true">𝕏</span> gizdusumandnode
        </a>
      </div>
      <p className="lp-footer-fine">
        This is independent software, not affiliated with, sponsored or endorsed by the Stellar Development Foundation.
        “Stellar” is a trademark of the Stellar Development Foundation.
      </p>
    </footer>
  );
}
