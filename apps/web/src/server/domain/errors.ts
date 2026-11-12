export type DomainErrorCode = "NOT_FOUND" | "FORBIDDEN" | "PROFILE_REQUIRED" | "INVALID_STATE";

/** Expected, user-facing failures. Anything else is a bug and should surface as a 500. */
export class DomainError extends Error {
  constructor(
    public readonly code: DomainErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "DomainError";
  }
}

export function isDomainError(error: unknown): error is DomainError {
  return error instanceof DomainError;
}
