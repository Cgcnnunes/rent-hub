import type { Page } from '@playwright/test';

import { USER_ID, error } from './backend';
import { SIGNED_CONTRACT_ID } from './contracts-backend';
import {
  ARCHIVED_PROPERTY_ID,
  PROPERTY_ID,
  TENANT_ID,
} from './portfolio-backend';

const DOCUMENTS_ROUTE = /\/api\/v1\/accounts\/[^/]+\/documents/;
const DOCUMENT_PATH =
  /^\/accounts\/[^/]+\/documents(?:\/([^/]+))?(\/content)?$/;
const NAME_HEADER = 'x-document-name';
const NOW = '2026-12-08T12:00:00.000Z';
const FILE_CONTENT = '%PDF-1.7 ficheiro de teste';

export const PHOTO_ID = 'document-2';
export const CONTRACT_DOCUMENT_ID = 'document-1';

type Fields = Record<string, unknown>;

interface StoredDocument {
  createdAt: string;
  id: string;
  mediaType: string;
  name: string;
  recordId: string;
  recordType: string;
  sizeBytes: number;
  updatedAt: string;
  uploadedByUserId: string;
}

export interface Documents {
  documents: StoredDocument[];
  // Answers the next change with this error instead of applying it.
  failNext: { code: string; fields?: string[]; status: number } | null;
  requests: {
    body: Fields | null;
    contentType: string | null;
    method: string;
    name: string | null;
    path: string;
    query: string;
    size: number;
  }[];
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
    mediaType,
    name,
    recordId,
    recordType,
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
    uploadsAvailable: true,
  };
}

// Answers the document endpoints. Register it last so that it takes these paths.
export async function mockDocuments(
  page: Page,
  documents: Documents,
): Promise<void> {
  let sequence = 0;

  await page.route(DOCUMENTS_ROUTE, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace('/api/v1', '');
    const method = request.method();
    const headers = request.headers();
    const isUpload = method === 'POST';
    const [, documentId, content] = DOCUMENT_PATH.exec(path) ?? [];

    documents.requests.push({
      body: isUpload ? null : ((request.postDataJSON() ?? null) as Fields),
      contentType: headers['content-type'] ?? null,
      method,
      name: headers[NAME_HEADER] ?? null,
      path,
      query: url.search,
      size: isUpload ? (request.postDataBuffer()?.byteLength ?? 0) : 0,
    });

    if (method !== 'GET' && documents.failNext) {
      const { code, fields, status } = documents.failNext;

      documents.failNext = null;

      return error(route, status, code, fields);
    }

    if (documentId === 'status') {
      return route.fulfill({
        json: {
          data: {
            documentCount: documents.documents.length,
            uploadsAvailable: documents.uploadsAvailable,
            usedBytes: documents.documents.reduce(
              (total, document) => total + document.sizeBytes,
              0,
            ),
          },
        },
      });
    }

    if (documentId === undefined && method === 'GET') {
      const recordType = url.searchParams.get('recordType');
      const recordId = url.searchParams.get('recordId');

      return route.fulfill({
        json: {
          data: documents.documents.filter(
            (document) =>
              (recordType === null || document.recordType === recordType) &&
              (recordId === null || document.recordId === recordId),
          ),
          page: { nextCursor: null },
        },
      });
    }

    if (documentId === undefined) {
      if (!documents.uploadsAvailable) {
        return error(route, 503, 'UPLOADS_UNAVAILABLE');
      }

      sequence += 1;

      const created = stored(
        `document-new-${sequence}`,
        decodeURIComponent(headers[NAME_HEADER] ?? ''),
        headers['content-type'] ?? '',
        request.postDataBuffer()?.byteLength ?? 0,
        url.searchParams.get('recordType') ?? '',
        url.searchParams.get('recordId') ?? '',
        NOW,
      );

      documents.documents.unshift(created);

      return route.fulfill({ json: { data: created }, status: 201 });
    }

    const found = documents.documents.find(
      (document) => document.id === documentId,
    );

    if (!found) return error(route, 404, 'NOT_FOUND');

    if (content) {
      return route.fulfill({
        body: FILE_CONTENT,
        contentType: found.mediaType,
        headers: { 'content-disposition': 'attachment' },
      });
    }

    if (method === 'DELETE') {
      documents.documents = documents.documents.filter(
        (document) => document !== found,
      );

      return route.fulfill({ status: 204 });
    }

    if (method === 'PATCH') {
      Object.assign(found, request.postDataJSON() as Fields, {
        updatedAt: NOW,
      });
    }

    return route.fulfill({ json: { data: found } });
  });
}
