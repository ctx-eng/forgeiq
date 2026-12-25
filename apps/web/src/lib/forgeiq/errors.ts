export type ForgeIQErrorCode =
  | "AUTH_NOT_CONFIGURED"
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "INVALID_REQUEST"
  | "NOT_FOUND"
  | "DATABASE_NOT_CONFIGURED"
  | "DATABASE_UNAVAILABLE"
  | "SERVICE_UNAVAILABLE"
  | "CONFLICT"
  | "STATE_TRANSITION_INVALID"
  | "VALIDATION_GATE_FAILED"
  | "STALE_PATCH"
  | "GITHUB_NOT_CONFIGURED"
  | "GITHUB_API_ERROR"
  | "INTERNAL";

const STATUS_BY_CODE: Record<ForgeIQErrorCode, number> = {
  AUTH_NOT_CONFIGURED: 503,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  INVALID_REQUEST: 400,
  NOT_FOUND: 404,
  DATABASE_NOT_CONFIGURED: 503,
  DATABASE_UNAVAILABLE: 503,
  SERVICE_UNAVAILABLE: 503,
  CONFLICT: 409,
  STATE_TRANSITION_INVALID: 409,
  VALIDATION_GATE_FAILED: 422,
  STALE_PATCH: 409,
  GITHUB_NOT_CONFIGURED: 503,
  GITHUB_API_ERROR: 502,
  INTERNAL: 500,
};

export class ForgeIQServiceError extends Error {
  readonly code: ForgeIQErrorCode;
  readonly status: number;
  readonly details?: Record<string, unknown>;

  constructor(code: ForgeIQErrorCode, message: string, options?: { details?: Record<string, unknown>; cause?: unknown }) {
    super(message, options?.cause ? { cause: options.cause } : undefined);
    this.name = "ForgeIQServiceError";
    this.code = code;
    this.status = STATUS_BY_CODE[code];
    this.details = options?.details;
  }
}

export interface ForgeIQErrorBody {
  error: {
    code: ForgeIQErrorCode | "INTERNAL";
    message: string;
    requestId: string;
    details?: Record<string, unknown>;
  };
}

/** Normalizes thrown values into a safe, typed error body. Unexpected errors never leak messages. */
export function toErrorBody(error: unknown, requestId: string): { status: number; body: ForgeIQErrorBody } {
  if (error instanceof ForgeIQServiceError) {
    return {
      status: error.status,
      body: {
        error: {
          code: error.code,
          message: error.message,
          requestId,
          ...(error.details ? { details: error.details } : {}),
        },
      },
    };
  }
  return {
    status: 500,
    body: { error: { code: "INTERNAL", message: "Unexpected server error.", requestId } },
  };
}

export function isForgeIQServiceError(error: unknown): error is ForgeIQServiceError {
  return error instanceof ForgeIQServiceError;
}
