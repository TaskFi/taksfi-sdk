export const ErrorCode = {
  NETWORK_ERROR: "NETWORK_ERROR",
  AUTH_FAILED: "AUTH_FAILED",
  NOT_AUTHENTICATED: "NOT_AUTHENTICATED",
  RATE_LIMITED: "RATE_LIMITED",
  VALIDATION_ERROR: "VALIDATION_ERROR",
  NOT_FOUND: "NOT_FOUND",
  CONFLICT: "CONFLICT",
  FORBIDDEN: "FORBIDDEN",
  SERVER_ERROR: "SERVER_ERROR",
} as const;

export type ErrorCodeValue = (typeof ErrorCode)[keyof typeof ErrorCode];

export class TaskFiError extends Error {
  readonly code: ErrorCodeValue;
  readonly status: number | undefined;
  readonly details: unknown;

  constructor(
    message: string,
    code: ErrorCodeValue,
    status?: number,
    details?: unknown,
  ) {
    super(message);
    this.name = "TaskFiError";
    this.code = code;
    this.status = status;
    this.details = details;
  }
}
