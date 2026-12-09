import {
  DOCUMENT_MAXIMUM_BYTES,
  DOCUMENT_NAME_HEADER,
  DOCUMENT_NAME_MAXIMUM_LENGTH,
} from '@rent-hub/contracts';
import type {
  DocumentFile,
  DocumentListResponse,
  DocumentMediaType,
  DocumentResponse,
  DocumentStatusResponse,
} from '@rent-hub/contracts';

import { accountApiError } from './account-routes.ts';
import { DocumentError } from './application/documents/document-service.ts';
import type {
  DocumentChanges,
  DocumentListFilter,
  DocumentService,
  RecordReference,
} from './application/documents/document-service.ts';
import type { RequireUser } from './auth-routes.ts';
import {
  downloadName,
  isDocumentMediaType,
  isDocumentName,
  isDocumentRecordType,
} from './domain/documents.ts';
import {
  ApiError,
  apiNotFound,
  forbidden,
  malformedRequest,
  unsupportedMediaType,
  validationFailed,
} from './errors.ts';
import {
  IDENTIFIER_PATTERN,
  createReader,
  finish,
  requiredText,
} from './field-reader.ts';
import { API_BASE_PATH } from './handler.ts';
import type { Route } from './handler.ts';
import {
  CACHE_CONTROL_HEADER,
  CONTENT_LENGTH_HEADER,
  CONTENT_TYPE_HEADER,
  CREATED_STATUS,
  DELETE_METHOD,
  GET_METHOD,
  NO_STORE,
  PATCH_METHOD,
  PAYLOAD_TOO_LARGE_STATUS,
  POST_METHOD,
  SERVICE_UNAVAILABLE_STATUS,
  UNPROCESSABLE_STATUS,
} from './http.ts';
import { INVALID_CODE, REQUIRED_CODE, readJsonObject } from './request-body.ts';
import { createUserRoutes, json, noContent } from './user-routes.ts';
import type { RouteDefinition } from './user-routes.ts';

const DOCUMENTS_PATH = `${API_BASE_PATH}/accounts/:accountId/documents`;
const STATUS_PATH = `${DOCUMENTS_PATH}/status`;
const DOCUMENT_PATH = `${DOCUMENTS_PATH}/:documentId`;
const CONTENT_PATH = `${DOCUMENT_PATH}/content`;

const RECORD_TYPE_FIELD = 'recordType';
const RECORD_ID_FIELD = 'recordId';
const NAME_FIELD = 'name';
const FILE_FIELD = 'file';
const UPDATE_FIELDS = [NAME_FIELD, RECORD_ID_FIELD, RECORD_TYPE_FIELD];
const FILTER_PARAMETERS = [RECORD_ID_FIELD, RECORD_TYPE_FIELD];

const CONTENT_MISMATCH_CODE = 'CONTENT_MISMATCH';
const RECORD_NOT_FOUND_CODE = 'NOT_FOUND';

const MEDIA_TYPE_SEPARATOR = ';';
const CONTENT_DISPOSITION_HEADER = 'content-disposition';
const CONTENT_SECURITY_POLICY_HEADER = 'content-security-policy';
const CONTENT_TYPE_OPTIONS_HEADER = 'x-content-type-options';
// A downloaded file is never run or shown as a page of this site.
const DOWNLOAD_POLICY = "default-src 'none'; sandbox";
const NO_SNIFF = 'nosniff';
// Characters that encodeURIComponent leaves alone but RFC 5987 does not allow.
const UNESCAPED_PATTERN = /['()*]/g;
const HEXADECIMAL = 16;
const LAST_PAGE = { nextCursor: null };

function toApiError(error: unknown): ApiError | null {
  if (!(error instanceof DocumentError)) return accountApiError(error);

  switch (error.reason) {
    case 'file_rejected':
      return new ApiError(
        UNPROCESSABLE_STATUS,
        'FILE_REJECTED',
        'The file did not pass the security check.',
      );
    case 'forbidden':
      return forbidden();
    case 'invalid_content':
      return validationFailed([
        { code: CONTENT_MISMATCH_CODE, field: FILE_FIELD },
      ]);
    case 'not_found':
      return apiNotFound();
    case 'record_not_found':
      return validationFailed([
        { code: RECORD_NOT_FOUND_CODE, field: RECORD_ID_FIELD },
      ]);
    case 'scan_failed':
      return new ApiError(
        SERVICE_UNAVAILABLE_STATUS,
        'SCAN_UNAVAILABLE',
        'The file could not be checked. Nothing was saved; try again later.',
      );
    case 'too_large':
      return fileTooLarge();
    case 'uploads_unavailable':
      return new ApiError(
        SERVICE_UNAVAILABLE_STATUS,
        'UPLOADS_UNAVAILABLE',
        'Uploading documents is not available yet.',
      );
  }
}

function fileTooLarge(): ApiError {
  return new ApiError(
    PAYLOAD_TOO_LARGE_STATUS,
    'FILE_TOO_LARGE',
    'The file is larger than the limit.',
  );
}

function isIdentifier(value: string): boolean {
  return IDENTIFIER_PATTERN.test(value);
}

function requireKnownParameters(url: URL): void {
  for (const name of url.searchParams.keys()) {
    if (
      !FILTER_PARAMETERS.includes(name) ||
      url.searchParams.getAll(name).length > 1
    ) {
      throw malformedRequest();
    }
  }
}

function readFilter(url: URL): DocumentListFilter {
  requireKnownParameters(url);

  const recordType = url.searchParams.get(RECORD_TYPE_FIELD);

  const recordId = url.searchParams.get(RECORD_ID_FIELD);

  if (recordType !== null && !isDocumentRecordType(recordType)) {
    throw malformedRequest();
  }

  // An identifier alone does not say which kind of record it names.
  if (recordId !== null && (recordType === null || !isIdentifier(recordId))) {
    throw malformedRequest();
  }

  return { recordId, recordType };
}

function readTarget(url: URL): RecordReference {
  requireKnownParameters(url);

  const recordType = url.searchParams.get(RECORD_TYPE_FIELD);

  const recordId = url.searchParams.get(RECORD_ID_FIELD);

  if (
    !isDocumentRecordType(recordType) ||
    recordId === null ||
    !isIdentifier(recordId)
  ) {
    throw validationFailed([
      ...(isDocumentRecordType(recordType)
        ? []
        : [{ code: INVALID_CODE, field: RECORD_TYPE_FIELD }]),
      ...(recordId !== null && isIdentifier(recordId)
        ? []
        : [{ code: INVALID_CODE, field: RECORD_ID_FIELD }]),
    ]);
  }

  return { recordId, recordType };
}

function readMediaType(request: Request): DocumentMediaType {
  const mediaType = request.headers
    .get(CONTENT_TYPE_HEADER)
    ?.split(MEDIA_TYPE_SEPARATOR)[0]
    .trim()
    .toLowerCase();

  if (!isDocumentMediaType(mediaType)) throw unsupportedMediaType();

  return mediaType;
}

function readName(request: Request): string {
  const encoded = request.headers.get(DOCUMENT_NAME_HEADER);

  if (encoded === null || encoded.trim().length === 0) {
    throw validationFailed([{ code: REQUIRED_CODE, field: NAME_FIELD }]);
  }

  let name: string;

  try {
    name = decodeURIComponent(encoded).trim();
  } catch {
    throw validationFailed([{ code: INVALID_CODE, field: NAME_FIELD }]);
  }

  if (!isDocumentName(name)) {
    throw validationFailed([{ code: INVALID_CODE, field: NAME_FIELD }]);
  }

  return name;
}

/** Reads the file without ever holding more than the limit in memory. */
async function readFile(request: Request): Promise<Uint8Array> {
  if (
    Number(request.headers.get(CONTENT_LENGTH_HEADER)) > DOCUMENT_MAXIMUM_BYTES
  ) {
    throw fileTooLarge();
  }

  if (!request.body) {
    throw validationFailed([{ code: REQUIRED_CODE, field: FILE_FIELD }]);
  }

  const reader = request.body.getReader();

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

  if (size === 0) {
    throw validationFailed([{ code: REQUIRED_CODE, field: FILE_FIELD }]);
  }

  const content = new Uint8Array(size);

  let offset = 0;

  for (const chunk of chunks) {
    content.set(chunk, offset);

    offset += chunk.byteLength;
  }

  return content;
}

function parseChanges(input: Record<string, unknown>): DocumentChanges {
  const reader = createReader(input, UPDATE_FIELDS, true);

  const name = requiredText(
    reader,
    NAME_FIELD,
    DOCUMENT_NAME_MAXIMUM_LENGTH,
    isDocumentName,
  );

  const recordType = input[RECORD_TYPE_FIELD];

  const recordId = input[RECORD_ID_FIELD];

  const moves = recordType !== undefined || recordId !== undefined;

  if (moves && !isDocumentRecordType(recordType)) {
    reader.problems.push({ code: INVALID_CODE, field: RECORD_TYPE_FIELD });
  }

  if (moves && (typeof recordId !== 'string' || !isIdentifier(recordId))) {
    reader.problems.push({ code: INVALID_CODE, field: RECORD_ID_FIELD });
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
    (character) =>
      `%${character.charCodeAt(0).toString(HEXADECIMAL).toUpperCase()}`,
  );
}

/** Hands the bytes to the response without copying them when they allow it. */
function responseBody(content: Uint8Array): Uint8Array<ArrayBuffer> {
  return content.buffer instanceof ArrayBuffer
    ? new Uint8Array(content.buffer, content.byteOffset, content.byteLength)
    : new Uint8Array(content);
}

function download(document: DocumentFile, content: Uint8Array): Response {
  const fileName = encodeFileName(
    downloadName(document.name, document.mediaType),
  );

  return new Response(responseBody(content), {
    headers: {
      [CACHE_CONTROL_HEADER]: NO_STORE,
      [CONTENT_DISPOSITION_HEADER]: `attachment; filename*=UTF-8''${fileName}`,
      [CONTENT_LENGTH_HEADER]: String(content.byteLength),
      [CONTENT_SECURITY_POLICY_HEADER]: DOWNLOAD_POLICY,
      [CONTENT_TYPE_HEADER]: document.mediaType,
      [CONTENT_TYPE_OPTIONS_HEADER]: NO_SNIFF,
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
      method: GET_METHOD,
      pattern: STATUS_PATH,
    },
    {
      async handle({ parameters, url, user }) {
        const body: DocumentListResponse = {
          data: await documents.list(
            user,
            parameters.accountId,
            readFilter(url),
          ),
          page: LAST_PAGE,
        };

        return json(body);
      },
      method: GET_METHOD,
      pattern: DOCUMENTS_PATH,
    },
    {
      async handle({ parameters, request, url, user }) {
        const target = readTarget(url);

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

        return json(body, CREATED_STATUS);
      },
      method: POST_METHOD,
      pattern: DOCUMENTS_PATH,
    },
    {
      async handle({ parameters, user }) {
        const body: DocumentResponse = {
          data: await documents.get(
            user,
            parameters.accountId,
            parameters.documentId,
          ),
        };

        return json(body);
      },
      method: GET_METHOD,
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
      method: GET_METHOD,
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
      method: PATCH_METHOD,
      pattern: DOCUMENT_PATH,
    },
    {
      async handle({ parameters, user }) {
        await documents.remove(
          user,
          parameters.accountId,
          parameters.documentId,
        );

        return noContent();
      },
      method: DELETE_METHOD,
      pattern: DOCUMENT_PATH,
    },
  ];

  return createUserRoutes(routes, requireUser, appOrigin, toApiError);
}
