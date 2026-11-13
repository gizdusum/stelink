"use client";

import { useActionState } from "react";
import { quickBriefAction } from "@/app/actions/demo";
import { SubmitButton } from "@/components/forms/SubmitButton";
import { EMPTY_FORM } from "@/lib/form";

/** Post a brief by typing one or two sentences and a budget. */
export function QuickBrief() {
  const [state, action] = useActionState(quickBriefAction, EMPTY_FORM);
  return (
    <form action={action} className="quick-brief">
      <label htmlFor="need" className="eyebrow">
        Describe what you need
      </label>
      <textarea
        id="need"
        name="need"
        className="input"
        rows={3}
        maxLength={600}
        required
        placeholder="For example: I need a React developer to add online ordering to my bakery website."
        defaultValue={state.values?.need ?? ""}
      />
      <div className="quick-brief-row">
        <label htmlFor="budget" className="sr-only">
          Budget in US dollars
        </label>
        <div className="quick-brief-budget">
          <span aria-hidden="true">$</span>
          <input id="budget" name="budget" className="input" inputMode="decimal" placeholder="Budget" defaultValue={state.values?.budget ?? "80"} required />
        </div>
        <SubmitButton className="btn btn-primary" pendingLabel="Posting…">
          Post brief
        </SubmitButton>
      </div>
      {state.message && (
        <p className="notice notice-error" role="alert">
          {state.message}
        </p>
      )}
    </form>
  );
}
