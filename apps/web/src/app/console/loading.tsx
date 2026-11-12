export default function ConsoleLoading() {
  return (
    <div className="ck-loading" role="status" aria-live="polite">
      <span className="pulse" aria-hidden="true" />
      Loading the console…
    </div>
  );
}
