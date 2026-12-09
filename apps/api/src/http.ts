export const GET_METHOD = 'GET';

export const HEAD_METHOD = 'HEAD';

export const POST_METHOD = 'POST';

export const PATCH_METHOD = 'PATCH';

export const PUT_METHOD = 'PUT';

export const DELETE_METHOD = 'DELETE';

export const OK_STATUS = 200;

export const CREATED_STATUS = 201;

export const ACCEPTED_STATUS = 202;

export const NO_CONTENT_STATUS = 204;

export const BAD_REQUEST_STATUS = 400;

export const UNAUTHORIZED_STATUS = 401;

export const FORBIDDEN_STATUS = 403;

export const NOT_FOUND_STATUS = 404;

export const CONFLICT_STATUS = 409;

export const PAYLOAD_TOO_LARGE_STATUS = 413;

export const UNSUPPORTED_MEDIA_TYPE_STATUS = 415;

export const UNPROCESSABLE_STATUS = 422;

export const TOO_MANY_REQUESTS_STATUS = 429;

export const INTERNAL_SERVER_ERROR_STATUS = 500;

export const SERVICE_UNAVAILABLE_STATUS = 503;

export const CACHE_CONTROL_HEADER = 'cache-control';

export const CONTENT_LENGTH_HEADER = 'content-length';

export const CONTENT_TYPE_HEADER = 'content-type';

export const COOKIE_HEADER = 'cookie';

export const ORIGIN_HEADER = 'origin';

export const REQUEST_ID_HEADER = 'x-request-id';

export const RETRY_AFTER_HEADER = 'retry-after';

export const SET_COOKIE_HEADER = 'set-cookie';

export const JSON_MEDIA_TYPE = 'application/json';

export const NO_STORE = 'no-store';

export interface RequestContext {
  clientAddress: string | null;
}
