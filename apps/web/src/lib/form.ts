export type FormState = {
  ok?: boolean;
  message?: string;
  errors?: Record<string, string>;
  /** Submitted values, echoed back so the form keeps what the user typed. */
  values?: Record<string, string>;
};

export const EMPTY_FORM: FormState = {};

/** Picks plain string fields out of FormData. Never echo passwords back. */
export function formValues(data: FormData, omit: string[] = ["password"]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of data.entries()) {
    if (typeof value === "string" && !omit.includes(key) && !key.startsWith("$")) out[key] = value;
  }
  return out;
}
