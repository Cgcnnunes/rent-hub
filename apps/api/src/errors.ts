import type { ErrorResponse } from '@rent-hub/contracts';

import { INTERNAL_SERVER_ERROR_STATUS, NOT_FOUND_STATUS } from './http.ts';

const INTERNAL_ERROR_CODE = 'INTERNAL_ERROR';

const INTERNAL_ERROR_MESSAGE = 'Internal server error.';

const NOT_FOUND_CODE = 'NOT_FOUND';

const NOT_FOUND_MESSAGE = 'Resource not found.';

function errorResponse(
  code: string,
  message: string,
  status: number,
): Response {
  const body: ErrorResponse = { error: { code, message } };

  return Response.json(body, { status });
}

export function internalError(): Response {
  return errorResponse(
    INTERNAL_ERROR_CODE,
    INTERNAL_ERROR_MESSAGE,
    INTERNAL_SERVER_ERROR_STATUS,
  );
}

export function notFound(): Response {
  return errorResponse(NOT_FOUND_CODE, NOT_FOUND_MESSAGE, NOT_FOUND_STATUS);
}
