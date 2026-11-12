import type { CSSProperties } from "react";

export type StageState = "done" | "current" | "todo";
export type Stage = { label: string; hint: string; state: StageState; color: string };

/** Where this deal stands, from first contact to settled payment. */
export function DealTimeline({ stages }: { stages: Stage[] }) {
  const current = stages.find((stage) => stage.state === "current") ?? stages[stages.length - 1];
  return (
    <ol className="deal-steps" aria-label={`Deal progress. Current step: ${current?.label ?? ""}`}>
      {stages.map((stage, index) => (
        <li
          key={stage.label}
          className={`deal-step is-${stage.state}`}
          style={{ "--c": stage.color } as CSSProperties}
          aria-current={stage.state === "current" ? "step" : undefined}
        >
          <span className="deal-step-mark" aria-hidden="true">
            {stage.state === "done" ? "✓" : index + 1}
          </span>
          <span className="deal-step-text">
            <b>{stage.label}</b>
            <span>{stage.hint}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}
