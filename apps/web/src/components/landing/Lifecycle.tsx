import { Fragment, type CSSProperties } from "react";

export type LifecycleStep = { label: string; color: string; state: "live" | "soon" };

export const LIFECYCLE: LifecycleStep[] = [
  { label: "Discover", color: "var(--amber)", state: "live" },
  { label: "Match", color: "var(--coral)", state: "live" },
  { label: "Agree", color: "var(--violet)", state: "live" },
  { label: "Approve", color: "var(--teal)", state: "live" },
  { label: "Get paid", color: "var(--mint)", state: "live" },
];

/** The five steps of a Stelink deal. A step that is not built yet would be drawn hollow. */
export function Lifecycle({ className }: { className?: string }) {
  const summary = LIFECYCLE.map((step) => `${step.label}${step.state === "soon" ? " (planned)" : ""}`).join(", ");
  return (
    <div className={`flow ${className ?? ""}`} role="img" aria-label={`How a deal moves: ${summary}`}>
      {LIFECYCLE.map((step, index) => (
        <Fragment key={step.label}>
          <div
            className={`flow-node is-${step.state}`}
            style={{ "--c": step.color, "--i": index } as CSSProperties}
          >
            <span className="flow-dot" />
            <span className="flow-label">{step.label}</span>
          </div>
          {index < LIFECYCLE.length - 1 && (
            <div className="flow-seg" style={{ "--i": index } as CSSProperties}>
              <i />
            </div>
          )}
        </Fragment>
      ))}
    </div>
  );
}
