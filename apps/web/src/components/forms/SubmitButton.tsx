"use client";

import { useFormStatus } from "react-dom";

type Props = {
  children: React.ReactNode;
  pendingLabel?: string;
  className?: string;
  name?: string;
  value?: string;
};

export function SubmitButton({ children, pendingLabel = "Working…", className = "btn btn-primary", name, value }: Props) {
  const { pending, data } = useFormStatus();
  // With several submit buttons, only the one that was pressed shows progress.
  const mine = pending && (!name || data?.get(name) === value);
  return (
    <button type="submit" className={className} name={name} value={value} disabled={pending} aria-busy={mine}>
      {mine ? pendingLabel : children}
    </button>
  );
}
