import {
  DOCUMENT_LETTER_TYPES,
  DOCUMENT_MEDIA_TYPES,
  DOCUMENT_RECORD_TYPES,
  HttpHeaderEnum,
  HttpMethodEnum,
  QueryParameterEnum,
} from '@rent-hub/contracts';
import type {
  DocumentFile,
  DocumentLetterType,
  DocumentMediaType,
  DocumentRecordType,
  DocumentRequest,
  DocumentStatus,
} from '@rent-hub/contracts';

import {
  apiDownload,
  apiRequest,
  apiUpload,
  dataOf,
  isObject,
  isOptionalText,
  parseNothing,
} from './api';
import type { ApiResult } from './api';

// The most the API gives at once.
const MAXIMUM_PAGE_SIZE = 100;

// How many documents the list of all documents shows at first, and how many more each time.
export const DOCUMENT_PAGE_SIZE = 25;

export interface DocumentPage {
  documents: DocumentFile[];
  nextCursor: string | null;
}

export interface RecordReference {
  recordId: string;
  recordType: DocumentRecordType;
}

/** Which letter of its contract a document is. Only the letter of a rent change names one. */
export interface LetterReference {
  letterType: DocumentLetterType;
  rentChangeId: string | null;
}

export function letterTypeOf(value: unknown): DocumentLetterType | null {
  return DOCUMENT_LETTER_TYPES.find((type) => type === value) ?? null;
}

export function mediaTypeOf(value: unknown): DocumentMediaType | null {
  return DOCUMENT_MEDIA_TYPES.find((type) => type === value) ?? null;
}

export function recordTypeOf(value: unknown): DocumentRecordType | null {
  return DOCUMENT_RECORD_TYPES.find((type) => type === value) ?? null;
}

function documentOf(value: unknown): DocumentFile | null {
  if (!isObject(value)) return null;

  const mediaType = mediaTypeOf(value.mediaType);

  const recordType = recordTypeOf(value.recordType);

  const { createdAt, id, name, recordId, rentChangeId, sizeBytes, updatedAt } = value;

  const { uploadedByUserId } = value;

  if (
    !mediaType ||
    !recordType ||
    typeof createdAt !== 'string' ||
    typeof id !== 'string' ||
    typeof name !== 'string' ||
    typeof recordId !== 'string' ||
    typeof sizeBytes !== 'number' ||
    typeof updatedAt !== 'string' ||
    typeof uploadedByUserId !== 'string'
  ) {
    return null;
  }

  return {
    createdAt,
    id,
    letterType: letterTypeOf(value.letterType),
    mediaType,
    name,
    recordId,
    recordType,
    // Missing for a moment after going back to a version of the API without letters.
    rentChangeId: typeof rentChangeId === 'string' ? rentChangeId : null,
    sizeBytes,
    updatedAt,
    uploadedByUserId,
  };
}

function parseDocument(value: unknown): DocumentFile | null {
  return documentOf(dataOf(value));
}

function parseDocuments(value: unknown): DocumentFile[] | null {
  const data = dataOf(value);

  if (!Array.isArray(data)) return null;

  const documents: DocumentFile[] = [];

  for (const entry of data) {
    const document = documentOf(entry);

    if (!document) return null;

    documents.push(document);
  }

  return documents;
}

function parsePage(value: unknown): DocumentPage | null {
  if (!isObject(value) || !isObject(value.page)) return null;

  const documents = parseDocuments(value);

  const { nextCursor } = value.page;

  return documents && isOptionalText(nextCursor) ? { documents, nextCursor } : null;
}

function parseStatus(value: unknown): DocumentStatus | null {
  const data = dataOf(value);

  if (!isObject(data)) return null;

  const { documentCount, uploadsAvailable, usedBytes } = data;

  return typeof documentCount === 'number' &&
    typeof uploadsAvailable === 'boolean' &&
    typeof usedBytes === 'number'
    ? { documentCount, uploadsAvailable, usedBytes }
    : null;
}

function documentsPath(accountId: string): string {
  return `/accounts/${accountId}/documents`;
}

function documentPath(accountId: string, documentId: string): string {
  return `${documentsPath(accountId)}/${documentId}`;
}

function uploadQuery(record: RecordReference, letter: LetterReference | null): string {
  const query = new URLSearchParams({
    [QueryParameterEnum.RECORD_TYPE]: record.recordType,
    [QueryParameterEnum.RECORD_ID]: record.recordId,
  });

  if (letter) query.set(QueryParameterEnum.LETTER_TYPE, letter.letterType);

  if (letter?.rentChangeId) query.set(QueryParameterEnum.RENT_CHANGE_ID, letter.rentChangeId);

  return `?${query.toString()}`;
}

function pageQuery(limit: number, cursor: string | null, record: RecordReference | null): string {
  const query = new URLSearchParams({
    [QueryParameterEnum.LIMIT]: String(limit),
    ...(record
      ? {
          [QueryParameterEnum.RECORD_ID]: record.recordId,
          [QueryParameterEnum.RECORD_TYPE]: record.recordType,
        }
      : {}),
    ...(cursor === null ? {} : { [QueryParameterEnum.CURSOR]: cursor }),
  });

  return `?${query.toString()}`;
}

function requestPage(
  accountId: string,
  limit: number,
  cursor: string | null,
  record: RecordReference | null = null,
): Promise<ApiResult<DocumentPage>> {
  return apiRequest(
    HttpMethodEnum.GET,
    `${documentsPath(accountId)}${pageQuery(limit, cursor, record)}`,
    parsePage,
  );
}

/** The newest documents, or those that follow a cursor. */
export function listDocumentPage(
  accountId: string,
  cursor: string | null,
): Promise<ApiResult<DocumentPage>> {
  return requestPage(accountId, DOCUMENT_PAGE_SIZE, cursor);
}

/** Every document of one record, asked for page by page. */
export async function listDocuments(
  accountId: string,
  record: RecordReference,
): Promise<ApiResult<DocumentFile[]>> {
  const documents: DocumentFile[] = [];

  let cursor: string | null = null;

  do {
    const page = await requestPage(accountId, MAXIMUM_PAGE_SIZE, cursor, record);

    if (!page.ok) return page;

    documents.push(...page.data.documents);

    cursor = page.data.nextCursor;
  } while (cursor !== null);

  return { data: documents, ok: true };
}

export function getDocumentStatus(accountId: string): Promise<ApiResult<DocumentStatus>> {
  return apiRequest(HttpMethodEnum.GET, `${documentsPath(accountId)}/status`, parseStatus);
}

export function getDocument(
  accountId: string,
  documentId: string,
): Promise<ApiResult<DocumentFile>> {
  return apiRequest(HttpMethodEnum.GET, documentPath(accountId, documentId), parseDocument);
}

// The file travels as the request body; its name goes in a header, away from the address.
export function uploadDocument(
  accountId: string,
  file: Blob,
  mediaType: DocumentMediaType,
  name: string,
  record: RecordReference,
  letter: LetterReference | null = null,
): Promise<ApiResult<DocumentFile>> {
  return apiUpload(
    `${documentsPath(accountId)}${uploadQuery(record, letter)}`,
    parseDocument,
    file,
    {
      [HttpHeaderEnum.CONTENT_TYPE]: mediaType,
      [HttpHeaderEnum.DOCUMENT_NAME]: encodeURIComponent(name),
    },
  );
}

export function updateDocument(
  accountId: string,
  documentId: string,
  changes: DocumentRequest,
): Promise<ApiResult<DocumentFile>> {
  return apiRequest(
    HttpMethodEnum.PATCH,
    documentPath(accountId, documentId),
    parseDocument,
    changes,
  );
}

export function deleteDocument(accountId: string, documentId: string): Promise<ApiResult<true>> {
  return apiRequest(HttpMethodEnum.DELETE, documentPath(accountId, documentId), parseNothing);
}

export function downloadDocument(accountId: string, documentId: string): Promise<ApiResult<Blob>> {
  return apiDownload(`${documentPath(accountId, documentId)}/content`);
}
