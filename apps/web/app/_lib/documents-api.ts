import {
  DOCUMENT_MEDIA_TYPES,
  DOCUMENT_RECORD_TYPES,
  HttpHeaderEnum,
  HttpMethodEnum,
  QueryParameterEnum,
} from '@rent-hub/contracts';
import type {
  DocumentFile,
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
const PAGE_SIZE = 100;

interface DocumentPage {
  documents: DocumentFile[];
  nextCursor: string | null;
}

export interface RecordReference {
  recordId: string;
  recordType: DocumentRecordType;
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

  const { createdAt, id, name, recordId, sizeBytes, updatedAt } = value;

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
    mediaType,
    name,
    recordId,
    recordType,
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

function recordQuery(record: RecordReference): string {
  return `?recordType=${record.recordType}&recordId=${record.recordId}`;
}

function pageQuery(record: RecordReference | null, cursor: string | null): string {
  const query = new URLSearchParams({
    [QueryParameterEnum.LIMIT]: String(PAGE_SIZE),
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

/** Every document, or every document of one record, asked for page by page. */
export async function listDocuments(
  accountId: string,
  record: RecordReference | null = null,
): Promise<ApiResult<DocumentFile[]>> {
  const documents: DocumentFile[] = [];

  let cursor: string | null = null;

  do {
    const page: ApiResult<DocumentPage> = await apiRequest(
      HttpMethodEnum.GET,
      `${documentsPath(accountId)}${pageQuery(record, cursor)}`,
      parsePage,
    );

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
): Promise<ApiResult<DocumentFile>> {
  return apiUpload(`${documentsPath(accountId)}${recordQuery(record)}`, parseDocument, file, {
    [HttpHeaderEnum.CONTENT_TYPE]: mediaType,
    [HttpHeaderEnum.DOCUMENT_NAME]: encodeURIComponent(name),
  });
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
