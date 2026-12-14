import {
  API_BASE_PATH,
  DOCUMENT_MAXIMUM_BYTES,
  DOCUMENT_NAME_MAXIMUM_LENGTH,
  DocumentLetterTypeEnum,
  DocumentRecordTypeEnum,
  ErrorCodeEnum,
  FieldErrorCodeEnum,
  HttpHeaderEnum,
  HttpMethodEnum,
  HttpStatusEnum,
  IDENTIFIER_PATTERN,
  QueryParameterEnum,
  RequestFieldEnum,
} from '@rent-hub/contracts';
import type {
  DocumentFile,
  DocumentListResponse,
  DocumentMediaType,
  DocumentResponse,
  DocumentStatusResponse,
} from '@rent-hub/contracts';

import { accountApiError } from './account-routes.ts';
import { DocumentError } from './application/documents/index.ts';
import type {
  DocumentChanges,
  DocumentListFilter,
  DocumentService,
  DocumentTarget,
  RecordReference,
} from './application/documents/index.ts';
import type { RequireUser } from './auth-routes.ts';
import {
  HEXADECIMAL,
  downloadName,
  isDocumentLetterType,
  isDocumentMediaType,
  isDocumentName,
  isDocumentRecordType,
} from './domain/index.ts';
import {
  ApiError,
  apiNotFound,
  forbidden,
  malformedRequest,
  unsupportedMediaType,
  validationFailed,
} from './errors.ts';
import { createReader, finish, requiredText } from './field-reader.ts';
import type { Route } from './handler.ts';
import { NO_STORE } from './http.ts';
import {
  MEDIA_TYPE_SEPARATOR,
  readJsonObject,
  readPage,
  requireKnownParameters,
} from './request-body.ts';
import { createUserRoutes, json, noContent } from './user-routes.ts';
import type { RouteDefinition } from './user-routes.ts';

const DOCUMENTS_PATH = `${API_BASE_PATH}/accounts/:accountId/documents`;
const STATUS_PATH = `${DOCUMENTS_PATH}/status`;
const DOCUMENT_PATH = `${DOCUMENTS_PATH}/:documentId`;
const CONTENT_PATH = `${DOCUMENT_PATH}/content`;

const UPDATE_FIELDS = [
  RequestFieldEnum.NAME,
  RequestFieldEnum.RECORD_ID,
  RequestFieldEnum.RECORD_TYPE,
];
const FILTER_PARAMETERS: readonly string[] = [
  QueryParameterEnum.RECORD_ID,
  QueryParameterEnum.RECORD_TYPE,
];
const UPLOAD_PARAMETERS: readonly string[] = [
  ...FILTER_PARAMETERS,
  QueryParameterEnum.LETTER_TYPE,
  QueryParameterEnum.RENT_CHANGE_ID,
];

// A downloaded file is never run or shown as a page of this site.
const DOWNLOAD_POLICY = "default-src 'none'; sandbox";
const NO_SNIFF = 'nosniff';
// Characters that encodeURIComponent leaves alone but RFC 5987 does not allow.
const UNESCAPED_PATTERN = /['()*]/g;

function toApiError(error: unknown): ApiError | null {
  if (!(error instanceof DocumentError)) return accountApiError(error);

  switch (error.reason) {
    case 'file_rejected':
      return new ApiError(
        HttpStatusEnum.UNPROCESSABLE,
        ErrorCodeEnum.FILE_REJECTED,
        'The file did not pass the security check.',
      );
    case 'forbidden':
      return forbidden();
    case 'invalid_content':
      return validationFailed([
        {
          code: FieldErrorCodeEnum.CONTENT_MISMATCH,
          field: RequestFieldEnum.FILE,
        },
      ]);
    case 'invalid_cursor':
      return malformedRequest();
    case 'letter_not_found':
      return validationFailed([
        {
          code: FieldErrorCodeEnum.NOT_FOUND,
          field: RequestFieldEnum.LETTER_TYPE,
        },
      ]);
    case 'not_found':
      return apiNotFound();
    case 'record_not_found':
      return validationFailed([
        {
          code: FieldErrorCodeEnum.NOT_FOUND,
          field: RequestFieldEnum.RECORD_ID,
        },
      ]);
    case 'scan_failed':
      return new ApiError(
        HttpStatusEnum.SERVICE_UNAVAILABLE,
        ErrorCodeEnum.SCAN_UNAVAILABLE,
        'The file could not be checked. Nothing was saved; try again later.',
      );
    case 'storage_full':
      return new ApiError(
        HttpStatusEnum.INSUFFICIENT_STORAGE,
        ErrorCodeEnum.STORAGE_FULL,
        'There is no space for more documents. Nothing was saved.',
      );
    case 'too_large':
      return fileTooLarge();
    case 'uploads_unavailable':
      return new ApiError(
        HttpStatusEnum.SERVICE_UNAVAILABLE,
        ErrorCodeEnum.UPLOADS_UNAVAILABLE,
        'Uploading documents is not available yet.',
      );
  }
}

function fileTooLarge(): ApiError {
  return new ApiError(
    HttpStatusEnum.PAYLOAD_TOO_LARGE,
    ErrorCodeEnum.FILE_TOO_LARGE,
    'The file is larger than the limit.',
  );
}

function isIdentifier(value: string): boolean {
  return IDENTIFIER_PATTERN.test(value);
}

// The parameters are already known to be allowed; see readPage.
function readFilter(url: URL): DocumentListFilter {
  const recordType = url.searchParams.get(QueryParameterEnum.RECORD_TYPE);

  const recordId = url.searchParams.get(QueryParameterEnum.RECORD_ID);

  if (recordType !== null && !isDocumentRecordType(recordType)) {
    throw malformedRequest();
  }

  // An identifier alone does not say which kind of record it names.
  if (recordId !== null && (recordType === null || !isIdentifier(recordId))) {
    throw malformedRequest();
  }

  return { recordId, recordType };
}

/** Which letter of the contract an uploaded file is. Only the letter of a rent change names one. */
function readLetter(
  url: URL,
  { recordType }: RecordReference,
): Pick<DocumentTarget, 'letterType' | 'rentChangeId'> {
  const letterType = url.searchParams.get(QueryParameterEnum.LETTER_TYPE);

  const rentChangeId = url.searchParams.get(QueryParameterEnum.RENT_CHANGE_ID);

  const isLetter =
    recordType === DocumentRecordTypeEnum.CONTRACT && isDocumentLetterType(letterType);

  if (letterType !== null && !isLetter) {
    throw validationFailed([
      { code: FieldErrorCodeEnum.INVALID, field: RequestFieldEnum.LETTER_TYPE },
    ]);
  }

  const namesChange = rentChangeId !== null && isIdentifier(rentChangeId);

  const needsChange = letterType === DocumentLetterTypeEnum.RENT_CHANGE;

  if (needsChange ? !namesChange : rentChangeId !== null) {
    throw validationFailed([
      { code: FieldErrorCodeEnum.INVALID, field: RequestFieldEnum.RENT_CHANGE_ID },
    ]);
  }

  return { letterType: isLetter ? letterType : null, rentChangeId };
}

function readRecord(url: URL): RecordReference {
  requireKnownParameters(url, UPLOAD_PARAMETERS);

  const recordType = url.searchParams.get(QueryParameterEnum.RECORD_TYPE);

  const recordId = url.searchParams.get(QueryParameterEnum.RECORD_ID);

  if (!isDocumentRecordType(recordType) || recordId === null || !isIdentifier(recordId)) {
    throw validationFailed([
      ...(isDocumentRecordType(recordType)
        ? []
        : [
            {
              code: FieldErrorCodeEnum.INVALID,
              field: RequestFieldEnum.RECORD_TYPE,
            },
          ]),
      ...(recordId !== null && isIdentifier(recordId)
        ? []
        : [
            {
              code: FieldErrorCodeEnum.INVALID,
              field: RequestFieldEnum.RECORD_ID,
            },
          ]),
    ]);
  }

  return { recordId, recordType };
}

function readMediaType(request: Request): DocumentMediaType {
  const mediaType = request.headers
    .get(HttpHeaderEnum.CONTENT_TYPE)
    ?.split(MEDIA_TYPE_SEPARATOR)[0]
    .trim()
    .toLowerCase();

  if (!isDocumentMediaType(mediaType)) throw unsupportedMediaType();

  return mediaType;
}

function readName(request: Request): string {
  const encoded = request.headers.get(HttpHeaderEnum.DOCUMENT_NAME);

  if (encoded === null || encoded.trim().length === 0) {
    throw validationFailed([{ code: FieldErrorCodeEnum.REQUIRED, field: RequestFieldEnum.NAME }]);
  }

  let name: string;

  try {
    name = decodeURIComponent(encoded).trim();
  } catch {
    throw validationFailed([{ code: FieldErrorCodeEnum.INVALID, field: RequestFieldEnum.NAME }]);
  }

  if (!isDocumentName(name)) {
    throw validationFailed([{ code: FieldErrorCodeEnum.INVALID, field: RequestFieldEnum.NAME }]);
  }

  return name;
}

function fileRequired(): ApiError {
  return validationFailed([{ code: FieldErrorCodeEnum.REQUIRED, field: RequestFieldEnum.FILE }]);
}

/** Reads a body of unknown size, and stops as soon as it is over the limit. */
async function readPieces(body: ReadableStream<Uint8Array>): Promise<Uint8Array> {
  const reader = body.getReader();

  const chunks: Uint8Array[] = [];

  let size = 0;

  for (;;) {
    const { done, value } = await reader.read();

    if (done) break;

    size += value.byteLength;

    if (size > DOCUMENT_MAXIMUM_BYTES) {
      await reader.cancel();

      throw fileTooLarge();
    }

    chunks.push(value);
  }

  const content = new Uint8Array(size);

  let offset = 0;

  for (const chunk of chunks) {
    content.set(chunk, offset);

    offset += chunk.byteLength;
  }

  return content;
}

/**
 * Reads the file without ever holding more than the limit in memory. HTTP ends a body at its
 * declared size, so one that fits is read by the runtime in one step: reading 20 MB in pieces took
 * about 100 ms of the Worker's CPU time.
 */
async function readFile(request: Request): Promise<Uint8Array> {
  const declaredBytes = Number(request.headers.get(HttpHeaderEnum.CONTENT_LENGTH));

  if (declaredBytes > DOCUMENT_MAXIMUM_BYTES) throw fileTooLarge();

  if (!request.body) throw fileRequired();

  const content =
    declaredBytes > 0
      ? new Uint8Array(await request.arrayBuffer())
      : await readPieces(request.body);

  if (content.byteLength === 0) throw fileRequired();

  return content;
}

function parseChanges(input: Record<string, unknown>): DocumentChanges {
  const reader = createReader(input, UPDATE_FIELDS, true);

  const name = requiredText(
    reader,
    RequestFieldEnum.NAME,
    DOCUMENT_NAME_MAXIMUM_LENGTH,
    isDocumentName,
  );

  const recordType = input[RequestFieldEnum.RECORD_TYPE];

  const recordId = input[RequestFieldEnum.RECORD_ID];

  const moves = recordType !== undefined || recordId !== undefined;

  if (moves && !isDocumentRecordType(recordType)) {
    reader.problems.push({
      code: FieldErrorCodeEnum.INVALID,
      field: RequestFieldEnum.RECORD_TYPE,
    });
  }

  if (moves && (typeof recordId !== 'string' || !isIdentifier(recordId))) {
    reader.problems.push({
      code: FieldErrorCodeEnum.INVALID,
      field: RequestFieldEnum.RECORD_ID,
    });
  }

  finish(reader);

  const changes: DocumentChanges = {};

  if (name !== undefined) changes.name = name;

  if (isDocumentRecordType(recordType) && typeof recordId === 'string') {
    changes.record = { recordId, recordType };
  }

  return changes;
}

function encodeFileName(name: string): string {
  return encodeURIComponent(name).replace(
    UNESCAPED_PATTERN,
    (character) => `%${character.charCodeAt(0).toString(HEXADECIMAL).toUpperCase()}`,
  );
}

// The body is the stream from storage, so the file is never held in memory as a whole.
function download(document: DocumentFile, content: ReadableStream<Uint8Array>): Response {
  const fileName = encodeFileName(downloadName(document.name, document.mediaType));

  return new Response(content, {
    headers: {
      [HttpHeaderEnum.CACHE_CONTROL]: NO_STORE,
      [HttpHeaderEnum.CONTENT_DISPOSITION]: `attachment; filename*=UTF-8''${fileName}`,
      [HttpHeaderEnum.CONTENT_LENGTH]: String(document.sizeBytes),
      [HttpHeaderEnum.CONTENT_SECURITY_POLICY]: DOWNLOAD_POLICY,
      [HttpHeaderEnum.CONTENT_TYPE]: document.mediaType,
      [HttpHeaderEnum.CONTENT_TYPE_OPTIONS]: NO_SNIFF,
    },
  });
}

export function createDocumentRoutes(
  documents: DocumentService,
  requireUser: RequireUser,
  appOrigin: string,
): Route {
  const routes: RouteDefinition[] = [
    {
      async handle({ parameters, user }) {
        const body: DocumentStatusResponse = {
          data: await documents.status(user, parameters.accountId),
        };

        return json(body);
      },
      method: HttpMethodEnum.GET,
      pattern: STATUS_PATH,
    },
    {
      async handle({ parameters, url, user }) {
        const page = readPage(url, FILTER_PARAMETERS);

        const listed = await documents.list(user, parameters.accountId, readFilter(url), page);

        const body: DocumentListResponse = {
          data: listed.documents,
          page: { nextCursor: listed.nextCursor },
        };

        return json(body);
      },
      method: HttpMethodEnum.GET,
      pattern: DOCUMENTS_PATH,
    },
    {
      async handle({ parameters, request, url, user }) {
        const record = readRecord(url);

        const target = { ...record, ...readLetter(url, record) };

        const mediaType = readMediaType(request);

        const name = readName(request);

        const body: DocumentResponse = {
          data: await documents.upload(user, parameters.accountId, {
            ...target,
            content: await readFile(request),
            mediaType,
            name,
          }),
        };

        return json(body, HttpStatusEnum.CREATED);
      },
      method: HttpMethodEnum.POST,
      pattern: DOCUMENTS_PATH,
    },
    {
      async handle({ parameters, user }) {
        const body: DocumentResponse = {
          data: await documents.get(user, parameters.accountId, parameters.documentId),
        };

        return json(body);
      },
      method: HttpMethodEnum.GET,
      pattern: DOCUMENT_PATH,
    },
    {
      async handle({ parameters, user }) {
        const { content, document } = await documents.content(
          user,
          parameters.accountId,
          parameters.documentId,
        );

        return download(document, content);
      },
      method: HttpMethodEnum.GET,
      pattern: CONTENT_PATH,
    },
    {
      async handle({ parameters, request, user }) {
        const body: DocumentResponse = {
          data: await documents.update(
            user,
            parameters.accountId,
            parameters.documentId,
            parseChanges(await readJsonObject(request)),
          ),
        };

        return json(body);
      },
      method: HttpMethodEnum.PATCH,
      pattern: DOCUMENT_PATH,
    },
    {
      async handle({ parameters, user }) {
        await documents.remove(user, parameters.accountId, parameters.documentId);

        return noContent();
      },
      method: HttpMethodEnum.DELETE,
      pattern: DOCUMENT_PATH,
    },
  ];

  return createUserRoutes(routes, requireUser, appOrigin, toApiError);
}
