"use client";

import { useActionState } from "react";
import { submitProposalAction } from "@/app/actions/deals";
import { Field } from "@/components/forms/Field";
import { SubmitButton } from "@/components/forms/SubmitButton";
import { EMPTY_FORM } from "@/lib/form";

export function ProposalForm({
  projectId,
  initial,
  resend,
}: {
  projectId: string;
  initial: Record<string, string>;
  resend: boolean;
}) {
  const [state, action] = useActionState(submitProposalAction.bind(null, projectId), EMPTY_FORM);
  const values = state.values ?? initial;
  const errors = state.errors ?? {};
  return (
    <form action={action} className="form-grid" noValidate>
      {state.message && (
        <p className="notice notice-error" role="alert">
          {state.message}
        </p>
      )}
      <div className="form-row">
        <Field id="amount" label="Your price (USD)" error={errors.amount} hint="Paid in USDC on Stellar testnet.">
          {(aria) => (
            <input {...aria} name="amount" className="input mono" inputMode="decimal" defaultValue={values.amount ?? ""} required />
          )}
        </Field>
        <Field id="durationDays" label="Days to deliver" error={errors.durationDays}>
          {(aria) => (
            <input
              {...aria}
              name="durationDays"
              className="input mono"
              inputMode="numeric"
              defaultValue={values.durationDays ?? ""}
              required
            />
          )}
        </Field>
      </div>
      <Field id="message" label="How you would do it" error={errors.message}>
        {(aria) => (
          <textarea {...aria} name="message" className="textarea" rows={5} maxLength={2000} defaultValue={values.message ?? ""} required />
        )}
      </Field>
      <div className="form-actions">
        <SubmitButton pendingLabel="Sending…">{resend ? "Update proposal" : "Send proposal"}</SubmitButton>
      </div>
    </form>
  );
}
