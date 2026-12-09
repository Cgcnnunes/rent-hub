import {
  DOCUMENT_MEDIA_TYPES,
  DOCUMENT_NAME_HEADER,
  DOCUMENT_RECORD_TYPES,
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
  parseNothing,
} from './api';
import type { ApiResult } from './api';

const GET_METHOD = 'GET';

const PATCH_METHOD = 'PATCH';

const DELETE_METHOD = 'DELETE';

const CONTENT_TYPE_HEADER = 'content-type';

export const UPLOADS_UNAVAILABLE_CODE = 'UPLOADS_UNAVAILABLE';

export const SCAN_UNAVAILABLE_CODE = 'SCAN_UNAVAILABLE';

export const FILE_REJECTED_CODE = 'FILE_REJECTED';

export const FILE_TOO_LARGE_CODE = 'FILE_TOO_LARGE';

export const UNSUPPORTED_MEDIA_TYPE_CODE = 'UNSUPPORTED_MEDIA_TYPE';

export const FILE_FIELD = 'file';

export const RECORD_ID_FIELD = 'recordId';

export const NAME_FIELD = 'name';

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

export function listDocuments(
  accountId: string,
  record: RecordReference | null = null,
): Promise<ApiResult<DocumentFile[]>> {
  return apiRequest(
    GET_METHOD,
    `${documentsPath(accountId)}${record ? recordQuery(record) : ''}`,
    parseDocuments,
  );
}

export function getDocumentStatus(
  accountId: string,
): Promise<ApiResult<DocumentStatus>> {
  return apiRequest(
    GET_METHOD,
    `${documentsPath(accountId)}/status`,
    parseStatus,
  );
}

export function getDocument(
  accountId: string,
  documentId: string,
): Promise<ApiResult<DocumentFile>> {
  return apiRequest(
    GET_METHOD,
    documentPath(accountId, documentId),
    parseDocument,
  );
}

// The file travels as the request body; its name goes in a header, away from the address.
export function uploadDocument(
  accountId: string,
  file: Blob,
  mediaType: DocumentMediaType,
  name: string,
  record: RecordReference,
): Promise<ApiResult<DocumentFile>> {
  return apiUpload(
    `${documentsPath(accountId)}${recordQuery(record)}`,
    parseDocument,
    file,
    {
      [CONTENT_TYPE_HEADER]: mediaType,
      [DOCUMENT_NAME_HEADER]: encodeURIComponent(name),
    },
  );
}

export function updateDocument(
  accountId: string,
  documentId: string,
  changes: DocumentRequest,
): Promise<ApiResult<DocumentFile>> {
  return apiRequest(
    PATCH_METHOD,
    documentPath(accountId, documentId),
    parseDocument,
    changes,
  );
}

export function deleteDocument(
  accountId: string,
  documentId: string,
): Promise<ApiResult<true>> {
  return apiRequest(
    DELETE_METHOD,
    documentPath(accountId, documentId),
    parseNothing,
  );
}

export function downloadDocument(
  accountId: string,
  documentId: string,
): Promise<ApiResult<Blob>> {
  return apiDownload(`${documentPath(accountId, documentId)}/content`);
}
