export type GuardErrorCode =
  | "INVALID_INPUT"
  | "INVALID_PROFILE"
  | "CREDENTIALS_UNAVAILABLE"
  | "PRINCIPAL_MISMATCH"
  | "CUSTOMER_NOT_ALLOWED"
  | "ACCOUNT_IDENTITY_MISMATCH"
  | "QUERY_REJECTED"
  | "API_ERROR"
  | "API_TIMEOUT"
  | "OUTPUT_EXISTS";

export class GuardError extends Error {
  readonly code: GuardErrorCode;
  readonly details?: Record<string, unknown>;
  readonly retryable: boolean;

  constructor(
    code: GuardErrorCode,
    message: string,
    options: { details?: Record<string, unknown>; retryable?: boolean } = {},
  ) {
    super(message);
    this.name = "GuardError";
    this.code = code;
    this.retryable = options.retryable ?? false;
    if (options.details !== undefined) this.details = options.details;
  }
}

export function asGuardError(error: unknown): GuardError {
  if (error instanceof GuardError) return error;
  const message = error instanceof Error ? error.message : String(error);
  return new GuardError("API_ERROR", message);
}
