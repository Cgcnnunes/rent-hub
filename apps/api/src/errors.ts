import type {
  ContractConflict,
  DepositBalanceDetails,
  ErrorCode,
  ErrorResponse,
  FieldError,
} from '@rent-hub/contracts';
import {
  ErrorCodeEnum,
  HttpHeaderEnum,
  HttpStatusEnum,
} from '@rent-hub/contracts';

const INTERNAL_ERROR_MESSAGE = 'Internal server error.';

const NOT_FOUND_MESSAGE = 'Resource not found.';

export class ApiError extends Error {
  readonly balances: DepositBalanceDetails | undefined;

  readonly code: ErrorCode;

  readonly conflicts: ContractConflict[] | undefined;

  readonly fields: FieldError[] | undefined;

  readonly headers: Record<string, string>;

  readonly status: number;

  constructor(
    status: number,
    code: ErrorCode,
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
      HttpStatusEnum.INTERNAL_SERVER_ERROR,
      ErrorCodeEnum.INTERNAL_ERROR,
      INTERNAL_ERROR_MESSAGE,
    ),
    requestId,
  );
}

export function notFound(requestId?: string): Response {
  return errorResponse(
    new ApiError(
      HttpStatusEnum.NOT_FOUND,
      ErrorCodeEnum.NOT_FOUND,
      NOT_FOUND_MESSAGE,
    ),
    requestId,
  );
}

export function malformedRequest(): ApiError {
  return new ApiError(
    HttpStatusEnum.BAD_REQUEST,
    ErrorCodeEnum.MALFORMED_REQUEST,
    'The request could not be read.',
  );
}

export function challengeInvalid(): ApiError {
  return new ApiError(
    HttpStatusEnum.BAD_REQUEST,
    ErrorCodeEnum.CHALLENGE_INVALID,
    'The link is invalid or has expired.',
  );
}

export function unauthenticated(headers: Record<string, string>): ApiError {
  return new ApiError(
    HttpStatusEnum.UNAUTHORIZED,
    ErrorCodeEnum.UNAUTHENTICATED,
    'Authentication is required.',
    { headers },
  );
}

export function invalidCredentials(): ApiError {
  return new ApiError(
    HttpStatusEnum.UNAUTHORIZED,
    ErrorCodeEnum.INVALID_CREDENTIALS,
    'The email or password is incorrect.',
  );
}

export function emailNotVerified(): ApiError {
  return new ApiError(
    HttpStatusEnum.FORBIDDEN,
    ErrorCodeEnum.EMAIL_NOT_VERIFIED,
    'The email address has not been verified.',
  );
}

export function forbidden(): ApiError {
  return new ApiError(
    HttpStatusEnum.FORBIDDEN,
    ErrorCodeEnum.FORBIDDEN,
    'You do not have permission to do this.',
  );
}

export function conflict(code: ErrorCode, message: string): ApiError {
  return new ApiError(HttpStatusEnum.CONFLICT, code, message);
}

export function contractConflict(conflicts: ContractConflict[]): ApiError {
  return new ApiError(
    HttpStatusEnum.CONFLICT,
    ErrorCodeEnum.CONTRACT_CONFLICT,
    'Another signed contract, or its unresolved renewal, holds this space on these dates.',
    { conflicts },
  );
}

export function depositBalanceNegative(
  details: DepositBalanceDetails,
): ApiError {
  return new ApiError(
    HttpStatusEnum.CONFLICT,
    ErrorCodeEnum.DEPOSIT_BALANCE_NEGATIVE,
    'This change leaves the tracked deposit balance below zero. Confirm the resulting balance to save it.',
    { balances: details },
  );
}

export function apiNotFound(): ApiError {
  return new ApiError(
    HttpStatusEnum.NOT_FOUND,
    ErrorCodeEnum.NOT_FOUND,
    NOT_FOUND_MESSAGE,
  );
}

export function invitationEmailMismatch(): ApiError {
  return new ApiError(
    HttpStatusEnum.FORBIDDEN,
    ErrorCodeEnum.INVITATION_EMAIL_MISMATCH,
    'This invitation was sent to a different email address.',
  );
}

export function originNotAllowed(): ApiError {
  return new ApiError(
    HttpStatusEnum.FORBIDDEN,
    ErrorCodeEnum.ORIGIN_NOT_ALLOWED,
    'The request origin is not allowed.',
  );
}

export function payloadTooLarge(): ApiError {
  return new ApiError(
    HttpStatusEnum.PAYLOAD_TOO_LARGE,
    ErrorCodeEnum.PAYLOAD_TOO_LARGE,
    'The request is too large.',
  );
}

export function unsupportedMediaType(): ApiError {
  return new ApiError(
    HttpStatusEnum.UNSUPPORTED_MEDIA_TYPE,
    ErrorCodeEnum.UNSUPPORTED_MEDIA_TYPE,
    'The content type is not supported.',
  );
}

export function validationFailed(fields: FieldError[]): ApiError {
  return new ApiError(
    HttpStatusEnum.UNPROCESSABLE,
    ErrorCodeEnum.VALIDATION_FAILED,
    'The request is invalid.',
    { fields },
  );
}

export function rateLimited(retryAfterSeconds: number): ApiError {
  return new ApiError(
    HttpStatusEnum.TOO_MANY_REQUESTS,
    ErrorCodeEnum.RATE_LIMITED,
    'Too many requests. Try again later.',
    { headers: { [HttpHeaderEnum.RETRY_AFTER]: String(retryAfterSeconds) } },
  );
}
