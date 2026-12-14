import type { Page } from '@playwright/test';

import { USER_ID } from './backend';
import {
  data,
  error,
  idSequence,
  listPage,
  notFound,
  queuedFailure,
  readRequest,
  recordItem,
  recordOf,
} from './mock-route';
import type { Failure, MockRequest, RecordedRequest } from './mock-route';
import { SIGNED_CONTRACT_ID } from './contracts-backend';
import { ARCHIVED_PROPERTY_ID, PROPERTY_ID, TENANT_ID } from './portfolio-backend';
import { NOW } from './fixtures';

const DOCUMENTS_ROUTE = /\/api\/v1\/accounts\/[^/]+\/documents/;
const DOCUMENT_PATH = /^\/accounts\/[^/]+\/documents(?:\/([^/]+))?(\/content)?$/;
const NAME_HEADER = 'x-document-name';
const FILE_CONTENT = '%PDF-1.7 ficheiro de teste';

export const PHOTO_ID = 'document-2';
export const CONTRACT_DOCUMENT_ID = 'document-1';

interface StoredDocument {
  createdAt: string;
  id: string;
  letterType: string | null;
  mediaType: string;
  name: string;
  recordId: string;
  recordType: string;
  rentChangeId: string | null;
  sizeBytes: number;
  updatedAt: string;
  uploadedByUserId: string;
}

/** Adds older documents of the property until there are this many. */
export function fillDocuments(documents: Documents, count: number): void {
  while (documents.documents.length < count) {
    const id = `document-${String(documents.documents.length + 1)}`;

    documents.documents.push(
      stored(
        id,
        `Recibo ${id}`,
        'application/pdf',
        1000,
        'property',
        PROPERTY_ID,
        '2025-01-01T10:00:00.000Z',
      ),
    );
  }
}

export interface Documents {
  documents: StoredDocument[];
  // Answers the next change with this error instead of applying it.
  failNext: Failure | null;
  // While set, an upload is answered only once this is resolved, like a slow security check.
  uploadHeld: Promise<void> | null;
  requests: (RecordedRequest & {
    contentType: string | null;
    name: string | null;
    size: number;
  })[];
  uploadsAvailable: boolean;
}

function stored(
  id: string,
  name: string,
  mediaType: string,
  sizeBytes: number,
  recordType: string,
  recordId: string,
  createdAt: string,
): StoredDocument {
  return {
    createdAt,
    id,
    letterType: null,
    mediaType,
    name,
    recordId,
    recordType,
    rentChangeId: null,
    sizeBytes,
    updatedAt: createdAt,
    uploadedByUserId: USER_ID,
  };
}

export function createDocuments(): Documents {
  return {
    documents: [
      stored(
        CONTRACT_DOCUMENT_ID,
        'Contrato assinado.pdf',
        'application/pdf',
        1_200_000,
        'contract',
        SIGNED_CONTRACT_ID,
        '2026-03-03T10:00:00.000Z',
      ),
      stored(
        PHOTO_ID,
        'Vistoria entrada',
        'image/jpeg',
        3_400_000,
        'property',
        PROPERTY_ID,
        '2026-01-02T10:00:00.000Z',
      ),
      stored(
        'document-3',
        'Comprovativo IBAN.pdf',
        'application/pdf',
        220_000,
        'tenant',
        TENANT_ID,
        '2025-12-28T10:00:00.000Z',
      ),
      stored(
        'document-4',
        'Caderneta predial.pdf',
        'application/pdf',
        640_000,
        'property',
        ARCHIVED_PROPERTY_ID,
        '2025-11-11T10:00:00.000Z',
      ),
    ],
    failNext: null,
    requests: [],
    uploadHeld: null,
    uploadsAvailable: true,
  };
}

interface DocumentsContext {
  documents: Documents;
  nextId: (prefix: string) => string;
}

function uploadSize(request: MockRequest): number {
  return request.method === 'POST' ? (request.request.postDataBuffer()?.byteLength ?? 0) : 0;
}

function documentStatus({ documents }: DocumentsContext, { route }: MockRequest): Promise<void> {
  return data(route, {
    documentCount: documents.documents.length,
    uploadsAvailable: documents.uploadsAvailable,
    usedBytes: documents.documents.reduce((total, document) => total + document.sizeBytes, 0),
  });
}

function documentList({ documents }: DocumentsContext, { route, url }: MockRequest): Promise<void> {
  const recordType = url.searchParams.get('recordType');
  const recordId = url.searchParams.get('recordId');

  const matching = documents.documents.filter(
    (document) =>
      (recordType === null || document.recordType === recordType) &&
      (recordId === null || document.recordId === recordId),
  );

  const cursor = url.searchParams.get('cursor');
  const start = matching.findIndex((document) => document.id === cursor) + 1;
  const end = start + Number(url.searchParams.get('limit'));

  return listPage(
    route,
    matching.slice(start, end),
    {},
    end < matching.length ? matching[end - 1].id : null,
  );
}

async function upload(
  { documents, nextId }: DocumentsContext,
  request: MockRequest,
): Promise<void> {
  const { route, url } = request;
  const headers = request.request.headers();

  await documents.uploadHeld;

  if (!documents.uploadsAvailable) {
    return error(route, 503, 'UPLOADS_UNAVAILABLE');
  }

  const created = stored(
    nextId('document'),
    decodeURIComponent(headers[NAME_HEADER] ?? ''),
    headers['content-type'] ?? '',
    uploadSize(request),
    url.searchParams.get('recordType') ?? '',
    url.searchParams.get('recordId') ?? '',
    NOW,
  );

  created.letterType = url.searchParams.get('letterType');
  created.rentChangeId = url.searchParams.get('rentChangeId');

  documents.documents.unshift(created);

  return data(route, created, 201);
}

function answerDocuments(context: DocumentsContext, request: MockRequest): Promise<void> {
  const [, documentId, content] = DOCUMENT_PATH.exec(request.path) ?? [];
  const { documents } = context;
  const { method, route } = request;

  if (documentId === 'status') return documentStatus(context, request);

  if (documentId === undefined) {
    return method === 'GET' ? documentList(context, request) : upload(context, request);
  }

  const found = documents.documents.find((document) => document.id === documentId);

  if (!found) return notFound(route);

  if (content) {
    return route.fulfill({
      body: FILE_CONTENT,
      contentType: found.mediaType,
      headers: { 'content-disposition': 'attachment' },
    });
  }

  return recordItem(request, found, {
    remove: () => {
      documents.documents = documents.documents.filter((document) => document !== found);
    },
  });
}

// Answers the document endpoints. Register it last so that it takes these paths.
export async function mockDocuments(page: Page, documents: Documents): Promise<void> {
  const context = { documents, nextId: idSequence() };

  await page.route(DOCUMENTS_ROUTE, (route) => {
    const request = readRequest(route);
    const headers = request.request.headers();

    documents.requests.push({
      ...recordOf(request),
      contentType: headers['content-type'] ?? null,
      name: headers[NAME_HEADER] ?? null,
      size: uploadSize(request),
    });

    return queuedFailure(documents, request) ?? answerDocuments(context, request);
  });
}
