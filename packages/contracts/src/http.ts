// The HTTP protocol values that the API and the website share. Each value is defined here once.

export const API_BASE_PATH = '/api/v1';

export const HttpMethodEnum = {
  DELETE: 'DELETE',
  GET: 'GET',
  HEAD: 'HEAD',
  PATCH: 'PATCH',
  POST: 'POST',
  PUT: 'PUT',
} as const;

export type HttpMethod = (typeof HttpMethodEnum)[keyof typeof HttpMethodEnum];

// In numeric order, which is how statuses are looked up.
// Each member names its number, so the numbers are not magic here.
/* eslint-disable @typescript-eslint/no-magic-numbers */
export const HttpStatusEnum = {
  OK: 200,
  CREATED: 201,
  ACCEPTED: 202,
  NO_CONTENT: 204,
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  PAYLOAD_TOO_LARGE: 413,
  UNSUPPORTED_MEDIA_TYPE: 415,
  UNPROCESSABLE: 422,
  TOO_MANY_REQUESTS: 429,
  INTERNAL_SERVER_ERROR: 500,
  SERVICE_UNAVAILABLE: 503,
  INSUFFICIENT_STORAGE: 507,
} as const;
/* eslint-enable @typescript-eslint/no-magic-numbers */

export type HttpStatus = (typeof HttpStatusEnum)[keyof typeof HttpStatusEnum];

// Header names; HTTP compares them without regard to case.
export const HttpHeaderEnum = {
  AUTHORIZATION: 'authorization',
  CACHE_CONTROL: 'cache-control',
  CONTENT_DISPOSITION: 'content-disposition',
  CONTENT_LENGTH: 'content-length',
  CONTENT_SECURITY_POLICY: 'content-security-policy',
  CONTENT_TYPE: 'content-type',
  CONTENT_TYPE_OPTIONS: 'x-content-type-options',
  COOKIE: 'cookie',
  // The name a document is saved under, sent with the file as the request body.
  DOCUMENT_NAME: 'x-document-name',
  // Makes a repeated request that records money record it once.
  IDEMPOTENCY_KEY: 'Idempotency-Key',
  ORIGIN: 'origin',
  REQUEST_ID: 'x-request-id',
  RETRY_AFTER: 'retry-after',
  SET_COOKIE: 'set-cookie',
} as const;

export type HttpHeader = (typeof HttpHeaderEnum)[keyof typeof HttpHeaderEnum];

export const MediaTypeEnum = {
  JPEG: 'image/jpeg',
  JSON: 'application/json',
  PDF: 'application/pdf',
  PNG: 'image/png',
} as const;

export type MediaType = (typeof MediaTypeEnum)[keyof typeof MediaTypeEnum];

// The code of an error answer. The website chooses its message by this code.
export const ErrorCodeEnum = {
  ACTIVE_COMMITMENTS: 'ACTIVE_COMMITMENTS',
  ALLOCATION_TOO_LARGE: 'ALLOCATION_TOO_LARGE',
  ALLOCATIONS_EXCEED_RECEIPT: 'ALLOCATIONS_EXCEED_RECEIPT',
  ALREADY_MEMBER: 'ALREADY_MEMBER',
  AMOUNT_BELOW_SETTLED: 'AMOUNT_BELOW_SETTLED',
  ARCHIVED: 'ARCHIVED',
  CHALLENGE_INVALID: 'CHALLENGE_INVALID',
  CONTRACT_CHANGED: 'CONTRACT_CHANGED',
  CONTRACT_CONFLICT: 'CONTRACT_CONFLICT',
  CONTRACT_HAS_EVENTS: 'CONTRACT_HAS_EVENTS',
  CONTRACT_HAS_PAYMENTS: 'CONTRACT_HAS_PAYMENTS',
  CONTRACT_NOT_SIGNED: 'CONTRACT_NOT_SIGNED',
  CONTRACT_RETAINED: 'CONTRACT_RETAINED',
  CONTRACT_SIGNED: 'CONTRACT_SIGNED',
  CONTRACT_STARTED: 'CONTRACT_STARTED',
  CONTRACT_STATE: 'CONTRACT_STATE',
  DEPOSIT_BALANCE_NEGATIVE: 'DEPOSIT_BALANCE_NEGATIVE',
  DOCUMENTS_ATTACHED: 'DOCUMENTS_ATTACHED',
  EMAIL_NOT_VERIFIED: 'EMAIL_NOT_VERIFIED',
  EXPENSE_ALREADY_LINKED: 'EXPENSE_ALREADY_LINKED',
  EXPENSE_OTHER_PROPERTY: 'EXPENSE_OTHER_PROPERTY',
  FILE_REJECTED: 'FILE_REJECTED',
  FILE_TOO_LARGE: 'FILE_TOO_LARGE',
  FORBIDDEN: 'FORBIDDEN',
  IDEMPOTENCY_KEY_REUSED: 'IDEMPOTENCY_KEY_REUSED',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  INVALID_STATUS_CHANGE: 'INVALID_STATUS_CHANGE',
  INVITATION_EMAIL_MISMATCH: 'INVITATION_EMAIL_MISMATCH',
  INVITATION_PENDING: 'INVITATION_PENDING',
  MAINTENANCE_CHANGED: 'MAINTENANCE_CHANGED',
  MALFORMED_REQUEST: 'MALFORMED_REQUEST',
  NO_PENDING_RENEWAL: 'NO_PENDING_RENEWAL',
  NOT_FOUND: 'NOT_FOUND',
  ORIGIN_NOT_ALLOWED: 'ORIGIN_NOT_ALLOWED',
  OWNER_CANNOT_CHANGE: 'OWNER_CANNOT_CHANGE',
  PARENT_DELETED: 'PARENT_DELETED',
  PAYLOAD_TOO_LARGE: 'PAYLOAD_TOO_LARGE',
  RATE_LIMITED: 'RATE_LIMITED',
  RECEIPT_ALLOCATED: 'RECEIPT_ALLOCATED',
  REDUCTION_TOO_LARGE: 'REDUCTION_TOO_LARGE',
  RENT_CHANGE_DATE_TAKEN: 'RENT_CHANGE_DATE_TAKEN',
  RENT_CHANGE_NOT_PROPOSED: 'RENT_CHANGE_NOT_PROPOSED',
  RENT_CHANGE_PREVIEW_OUTDATED: 'RENT_CHANGE_PREVIEW_OUTDATED',
  RENT_CHANGED: 'RENT_CHANGED',
  RENT_HAS_ACTIVITY: 'RENT_HAS_ACTIVITY',
  RENT_PERIOD_DELETED: 'RENT_PERIOD_DELETED',
  RENT_PERIOD_SUPPRESSED: 'RENT_PERIOD_SUPPRESSED',
  RENT_PERIOD_TAKEN: 'RENT_PERIOD_TAKEN',
  RENT_SCHEDULE_TOO_LONG: 'RENT_SCHEDULE_TOO_LONG',
  RETAINED_HISTORY: 'RETAINED_HISTORY',
  ROOM_NAME_TAKEN: 'ROOM_NAME_TAKEN',
  SCAN_UNAVAILABLE: 'SCAN_UNAVAILABLE',
  SERVICE_UNAVAILABLE: 'SERVICE_UNAVAILABLE',
  STORAGE_FULL: 'STORAGE_FULL',
  UNAUTHENTICATED: 'UNAUTHENTICATED',
  UNSUPPORTED_MEDIA_TYPE: 'UNSUPPORTED_MEDIA_TYPE',
  UPLOADS_UNAVAILABLE: 'UPLOADS_UNAVAILABLE',
  VALIDATION_FAILED: 'VALIDATION_FAILED',
} as const;

export type ErrorCode = (typeof ErrorCodeEnum)[keyof typeof ErrorCodeEnum];

// Why one field of a request was refused, inside a VALIDATION_FAILED answer.
export const FieldErrorCodeEnum = {
  // A file whose content is not what its media type says.
  CONTENT_MISMATCH: 'CONTENT_MISMATCH',
  INVALID: 'INVALID',
  // A record that the field names does not exist or cannot be reached.
  NOT_FOUND: 'NOT_FOUND',
  REQUIRED: 'REQUIRED',
  TOO_LONG: 'TOO_LONG',
  TOO_SHORT: 'TOO_SHORT',
  UNKNOWN_FIELD: 'UNKNOWN_FIELD',
} as const;

export type FieldErrorCode = (typeof FieldErrorCodeEnum)[keyof typeof FieldErrorCodeEnum];

// Names of the query parameters that the API reads.
export const QueryParameterEnum = {
  ARCHIVED: 'archived',
  CATEGORY: 'category',
  CURSOR: 'cursor',
  FROM: 'from',
  LETTER_TYPE: 'letterType',
  LIMIT: 'limit',
  PROPERTY_ID: 'propertyId',
  RECEIPT_ID: 'receiptId',
  RECORD_ID: 'recordId',
  RECORD_TYPE: 'recordType',
  RENT_CHANGE_ID: 'rentChangeId',
  STATUS: 'status',
  TO: 'to',
  YEAR: 'year',
} as const;

export type QueryParameter = (typeof QueryParameterEnum)[keyof typeof QueryParameterEnum];

// Names of the request body fields that a validation failure can name.
export const RequestFieldEnum = {
  ACCESS: 'access',
  ALLOCATIONS: 'allocations',
  AMOUNT: 'amount',
  AUTOMATIC: 'automatic',
  // The body as a whole, when it is not the object a request needs.
  BODY: 'body',
  CATEGORY: 'category',
  COMPLETED_DATE: 'completedDate',
  CURRENCY: 'currency',
  CURRENT_PASSWORD: 'currentPassword',
  DESCRIPTION: 'description',
  EMAIL: 'email',
  ESTIMATED_AMOUNT: 'estimatedAmount',
  EXPECTED_RENT_IDS: 'expectedRentIds',
  EXPENSE_DATE: 'expenseDate',
  FILE: 'file',
  LETTER_TYPE: 'letterType',
  NAME: 'name',
  PLANNED_DATE: 'plannedDate',
  READ: 'read',
  RECORD_ID: 'recordId',
  RECORD_TYPE: 'recordType',
  RENT_CHANGE_ID: 'rentChangeId',
  REPORTED_DATE: 'reportedDate',
  STATUS: 'status',
  TENANT_ID: 'tenantId',
  TITLE: 'title',
  TOKEN: 'token',
} as const;

export type RequestField = (typeof RequestFieldEnum)[keyof typeof RequestFieldEnum];

// Website pages that the API links to from the emails it sends.
/** Email links carry their token in the fragment, which browsers never send to a server. */
export const TOKEN_FRAGMENT_PREFIX = '#token=';

export const EmailLinkPathEnum = {
  ACCEPT_INVITATION: '/accept-invitation',
  RESET_PASSWORD: '/reset-password',
  VERIFY_EMAIL: '/verify-email',
} as const;

export type EmailLinkPath = (typeof EmailLinkPathEnum)[keyof typeof EmailLinkPathEnum];
