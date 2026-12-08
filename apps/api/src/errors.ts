import type {
  ContractConflict,
  DepositBalanceDetails,
  ErrorResponse,
  FieldError,
} from '@rent-hub/contracts';

import {
  BAD_REQUEST_STATUS,
  CONFLICT_STATUS,
  FORBIDDEN_STATUS,
  INTERNAL_SERVER_ERROR_STATUS,
  NOT_FOUND_STATUS,
  PAYLOAD_TOO_LARGE_STATUS,
  RETRY_AFTER_HEADER,
  TOO_MANY_REQUESTS_STATUS,
  UNAUTHORIZED_STATUS,
  UNPROCESSABLE_STATUS,
  UNSUPPORTED_MEDIA_TYPE_STATUS,
} from './http.ts';

const INTERNAL_ERROR_CODE = 'INTERNAL_ERROR';

const INTERNAL_ERROR_MESSAGE = 'Internal server error.';

const NOT_FOUND_CODE = 'NOT_FOUND';

const NOT_FOUND_MESSAGE = 'Resource not found.';

export class ApiError extends Error {
  readonly balances: DepositBalanceDetails | undefined;

  readonly code: string;

  readonly conflicts: ContractConflict[] | undefined;

  readonly fields: FieldError[] | undefined;

  readonly headers: Record<string, string>;

  readonly status: number;

  constructor(
    status: number,
    code: string,
    message: string,
    options: {
      balances?: DepositBalanceDetails;
      conflicts?: ContractConflict[];
      fields?: FieldError[];
      headers?: Record<string, string>;
    } = {},
  ) {
    super(message);

    this.balances = options.balances;

    this.code = code;

    this.conflicts = options.conflicts;

    this.fields = options.fields;

    this.headers = options.headers ?? {};

    this.status = status;
  }
}

export function errorResponse(error: ApiError, requestId?: string): Response {
  const body: ErrorResponse = {
    error: { code: error.code, message: error.message },
  };

  if (error.fields) body.error.details = { fields: error.fields };

  if (error.conflicts) {
    body.error.details = {
      conflicts: error.conflicts,
      fields: error.fields ?? [],
    };
  }

  if (error.balances) {
    body.error.details = {
      balances: error.balances,
      fields: error.fields ?? [],
    };
  }

  if (requestId !== undefined) body.error.requestId = requestId;

  return Response.json(body, { headers: error.headers, status: error.status });
}

export function internalError(requestId?: string): Response {
  return errorResponse(
    new ApiError(
      INTERNAL_SERVER_ERROR_STATUS,
      INTERNAL_ERROR_CODE,
      INTERNAL_ERROR_MESSAGE,
    ),
    requestId,
  );
}

export function notFound(requestId?: string): Response {
  return errorResponse(
    new ApiError(NOT_FOUND_STATUS, NOT_FOUND_CODE, NOT_FOUND_MESSAGE),
    requestId,
  );
}

export function malformedRequest(): ApiError {
  return new ApiError(
    BAD_REQUEST_STATUS,
    'MALFORMED_REQUEST',
    'The request could not be read.',
  );
}

export function challengeInvalid(): ApiError {
  return new ApiError(
    BAD_REQUEST_STATUS,
    'CHALLENGE_INVALID',
    'The link is invalid or has expired.',
  );
}

export function unauthenticated(headers: Record<string, string>): ApiError {
  return new ApiError(
    UNAUTHORIZED_STATUS,
    'UNAUTHENTICATED',
    'Authentication is required.',
    { headers },
  );
}

export function invalidCredentials(): ApiError {
  return new ApiError(
    UNAUTHORIZED_STATUS,
    'INVALID_CREDENTIALS',
    'The email or password is incorrect.',
  );
}

export function emailNotVerified(): ApiError {
  return new ApiError(
    FORBIDDEN_STATUS,
    'EMAIL_NOT_VERIFIED',
    'The email address has not been verified.',
  );
}

export function forbidden(): ApiError {
  return new ApiError(
    FORBIDDEN_STATUS,
    'FORBIDDEN',
    'You do not have permission to do this.',
  );
}

export function conflict(code: string, message: string): ApiError {
  return new ApiError(CONFLICT_STATUS, code, message);
}

export function contractConflict(conflicts: ContractConflict[]): ApiError {
  return new ApiError(
    CONFLICT_STATUS,
    'CONTRACT_CONFLICT',
    'Another signed contract, or its unresolved renewal, holds this space on these dates.',
    { conflicts },
  );
}

export function depositBalanceNegative(
  details: DepositBalanceDetails,
): ApiError {
  return new ApiError(
    CONFLICT_STATUS,
    'DEPOSIT_BALANCE_NEGATIVE',
    'This change leaves the tracked deposit balance below zero. Confirm the resulting balance to save it.',
    { balances: details },
  );
}

export function apiNotFound(): ApiError {
  return new ApiError(NOT_FOUND_STATUS, NOT_FOUND_CODE, NOT_FOUND_MESSAGE);
}

export function invitationEmailMismatch(): ApiError {
  return new ApiError(
    FORBIDDEN_STATUS,
    'INVITATION_EMAIL_MISMATCH',
    'This invitation was sent to a different email address.',
  );
}

export function originNotAllowed(): ApiError {
  return new ApiError(
    FORBIDDEN_STATUS,
    'ORIGIN_NOT_ALLOWED',
    'The request origin is not allowed.',
  );
}

export function payloadTooLarge(): ApiError {
  return new ApiError(
    PAYLOAD_TOO_LARGE_STATUS,
    'PAYLOAD_TOO_LARGE',
    'The request is too large.',
  );
}

export function unsupportedMediaType(): ApiError {
  return new ApiError(
    UNSUPPORTED_MEDIA_TYPE_STATUS,
    'UNSUPPORTED_MEDIA_TYPE',
    'The content type is not supported.',
  );
}

export function validationFailed(fields: FieldError[]): ApiError {
  return new ApiError(
    UNPROCESSABLE_STATUS,
    'VALIDATION_FAILED',
    'The request is invalid.',
    { fields },
  );
}

export function rateLimited(retryAfterSeconds: number): ApiError {
  return new ApiError(
    TOO_MANY_REQUESTS_STATUS,
    'RATE_LIMITED',
    'Too many requests. Try again later.',
    { headers: { [RETRY_AFTER_HEADER]: String(retryAfterSeconds) } },
  );
}
