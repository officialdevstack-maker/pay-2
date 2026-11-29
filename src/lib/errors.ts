export const ERROR_STATUS = {
  BAD_REQUEST: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CHECKOUT_NOT_FOUND: 404,
  MERCHANT_NOT_FOUND: 403,
  MERCHANT_UNAVAILABLE: 403,
  CHECKOUT_UNAVAILABLE: 409,
  CHECKOUT_CANCELLED: 409,
  CONFLICT: 409,
  VALIDATION_FAILED: 422,
  SELF_REQUEST: 422,
  PAYER_UNAVAILABLE: 422,
  REQUEST_NOT_FOUND: 404,
  REQUEST_UNAVAILABLE: 409,
  TOO_MANY_REQUESTS: 429,
  SCAN_INVALID: 422,
  TAG_REQUIRED: 409,
  INVALID_TAG: 422,
  TAG_TAKEN: 409,
  TAG_ALREADY_SET: 409,
  RATE_LIMITED: 429,
  INTERNAL: 500,
  SERVICE_UNAVAILABLE: 503,
} as const;

export type ErrorCode = keyof typeof ERROR_STATUS | (string & {});

export class AppError extends Error {
  readonly status: number;

  constructor(
    readonly code: ErrorCode,
    message: string,
    status?: number,
    readonly details?: Record<string, unknown>,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'AppError';
    this.status = status ?? ERROR_STATUS[code as keyof typeof ERROR_STATUS] ?? 400;
  }
}

export interface ErrorBody {
  error: { code: string; message: string; details?: Record<string, unknown>; requestId?: string };
}

export function toErrorBody(error: unknown, requestId?: string): { status: number; body: ErrorBody } {
  if (error instanceof AppError) {
    return {
      status: error.status,
      body: {
        error: {
          code: error.code,
          message: error.message,
          ...(error.details && { details: error.details }),
          ...(requestId && { requestId }),
        },
      },
    };
  }

  return {
    status: 500,
    body: {
      error: {
        code: 'INTERNAL',
        message: 'Something went wrong on our side. Try again.',
        ...(requestId && { requestId }),
      },
    },
  };
}
