export type DomainErrorCode =
  | "NOT_FOUND"
  | "FORBIDDEN"
  | "PROFILE_REQUIRED"
  | "INVALID_STATE"
  | "CONFLICT"
  | "PAYMENT_BLOCKED"
  | "WALLET_REQUIRED"
  | "INVALID_INPUT";

/** Expected, user-facing failures. Anything else is a bug and should surface as a 500. */
export class DomainError extends Error {
  constructor(
    public readonly code: DomainErrorCode,
    message: string,
    /** Machine-readable detail, for example a Stellar problem code. */
    public readonly detail?: string,
  ) {
    super(message);
    this.name = "DomainError";
  }
}

export function isDomainError(error: unknown): error is DomainError {
  return error instanceof DomainError;
}

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
