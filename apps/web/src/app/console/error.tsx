"use client";

export default function ConsoleError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="ck-page">
      <div className="ck-sheet">
        <span className="eyebrow">Something went wrong</span>
        <h1>We could not load this screen.</h1>
        <p className="ck-lede">Nothing was lost. Try again, and if it keeps happening, sign out and back in.</p>
        <button type="button" className="btn btn-primary" onClick={reset}>
          Try again
        </button>
      </div>
    </div>
  );
}
