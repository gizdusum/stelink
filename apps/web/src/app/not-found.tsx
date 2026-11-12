import Link from "next/link";

export default function NotFound() {
  return (
    <div className="auth">
      <header className="auth-top">
        <Link href="/" className="wordmark auth-brand" aria-label="Stelink home">
          stelink<span className="dot">.</span>
        </Link>
      </header>
      <main id="main" className="auth-main">
        <section className="auth-card">
          <span className="eyebrow">404</span>
          <h1>This page is not here</h1>
          <p className="auth-lede">The link may be old, or the project may be a draft that only its owner can see.</p>
          <Link href="/" className="btn btn-primary">
            Back to Stelink
          </Link>
        </section>
      </main>
    </div>
  );
}
