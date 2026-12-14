import type {
  DocumentFile,
  DocumentMediaType,
  DocumentRecordType,
  DocumentStatus,
} from '@rent-hub/contracts';
import {
  ActivityActionEnum,
  ActivityResourceEnum,
  AreaEnum,
  DOCUMENT_RECORD_TYPES,
} from '@rent-hub/contracts';

import {
  RECORD_AREAS,
  allows,
  allowsDocument,
  detectMediaType,
  isAcceptedSize,
  storageKey,
} from '../../domain/index.ts';
import type { AreaAccess, DocumentOperation } from '../../domain/index.ts';
import type { AccountService } from '../accounts/index.ts';
import type {
  ActivityRecord,
  FileStorage,
  MalwareScanner,
  PageRequest,
  ScanVerdict,
} from '../index.ts';
import type { AuthenticatedUser, Clock, Secrets } from '../auth/index.ts';
import { newDeletion } from '../lifecycle/index.ts';
import { CLEAN_VERDICT } from '../index.ts';
import type { PortfolioGuards } from '../portfolio/index.ts';
import type {
  DocumentAttachments,
  DocumentRecord,
  DocumentRepository,
  DocumentTarget,
} from './ports.ts';

export type DocumentErrorReason =
  | 'file_rejected'
  | 'forbidden'
  | 'invalid_content'
  | 'invalid_cursor'
  | 'letter_not_found'
  | 'not_found'
  | 'record_not_found'
  | 'scan_failed'
  | 'storage_full'
  | 'too_large'
  | 'uploads_unavailable';

export class DocumentError extends Error {
  readonly reason: DocumentErrorReason;

  constructor(reason: DocumentErrorReason) {
    super(reason);
    this.reason = reason;
  }
}

export interface RecordReference {
  recordId: string;
  recordType: DocumentRecordType;
}

export interface NewDocument extends DocumentTarget {
  content: Uint8Array;
  // The type the sender states; the content must really be of this type.
  mediaType: DocumentMediaType;
  name: string;
}

export interface DocumentChanges {
  name?: string;
  record?: RecordReference;
}

export interface DocumentContent {
  /** The file, read from storage as the response is sent. */
  content: ReadableStream<Uint8Array>;
  document: DocumentFile;
}

export interface DocumentPage {
  documents: DocumentFile[];
  nextCursor: string | null;
}

export interface DocumentListFilter {
  recordId: string | null;
  recordType: DocumentRecordType | null;
}

export interface DocumentDependencies {
  accounts: AccountService;
  clock: Clock;
  fileStorage: FileStorage;
  // The most bytes all accounts may store together; null where the storage sets its own limit.
  maximumStoredBytes: number | null;
  repository: DocumentRepository;
  // Without a scanner no file is accepted.
  scanner: MalwareScanner | null;
  secrets: Secrets;
}

export interface DocumentService {
  content(user: AuthenticatedUser, accountId: string, documentId: string): Promise<DocumentContent>;

  get(user: AuthenticatedUser, accountId: string, documentId: string): Promise<DocumentFile>;

  list(
    user: AuthenticatedUser,
    accountId: string,
    filter: DocumentListFilter,
    page: PageRequest,
  ): Promise<DocumentPage>;

  remove(user: AuthenticatedUser, accountId: string, documentId: string): Promise<void>;

  status(user: AuthenticatedUser, accountId: string): Promise<DocumentStatus>;

  update(
    user: AuthenticatedUser,
    accountId: string,
    documentId: string,
    changes: DocumentChanges,
  ): Promise<DocumentFile>;

  upload(user: AuthenticatedUser, accountId: string, document: NewDocument): Promise<DocumentFile>;
}

function toDocument(record: DocumentRecord): DocumentFile {
  return {
    createdAt: record.createdAt,
    id: record.id,
    letterType: record.letterType,
    mediaType: record.mediaType,
    name: record.name,
    recordId: record.recordId,
    recordType: record.recordType,
    rentChangeId: record.rentChangeId,
    sizeBytes: record.sizeBytes,
    updatedAt: record.updatedAt,
    uploadedByUserId: record.uploadedByUserId,
  };
}

function activity(
  record: DocumentRecord,
  action: string,
  actorUserId: string,
  id: string,
  occurredAt: string,
): ActivityRecord {
  return {
    accountId: record.accountId,
    action,
    actorUserId,
    area: AreaEnum.DOCUMENTS,
    associatedArea: RECORD_AREAS[record.recordType],
    id,
    occurredAt,
    resourceId: record.id,
    resourceType: ActivityResourceEnum.DOCUMENT,
  };
}

/**
 * Adds attached documents to what stops a property or a tenant from being
 * deleted. Rooms hold no documents.
 */
export function withDocumentBlocks(
  guards: PortfolioGuards,
  documents: DocumentAttachments,
): PortfolioGuards {
  return {
    linkBlocks: guards.linkBlocks,

    async propertyBlocks(accountId, propertyId) {
      return {
        ...(await guards.propertyBlocks(accountId, propertyId)),
        documents: await documents.hasActive(accountId, 'property', propertyId),
      };
    },

    roomBlocks: guards.roomBlocks,

    async tenantBlocks(accountId, tenantId) {
      return {
        ...(await guards.tenantBlocks(accountId, tenantId)),
        documents: await documents.hasActive(accountId, 'tenant', tenantId),
      };
    },
  };
}

export function createDocumentService(dependencies: DocumentDependencies): DocumentService {
  const { accounts, clock, fileStorage, maximumStoredBytes, repository, scanner, secrets } =
    dependencies;

  async function accessOf(user: AuthenticatedUser, accountId: string): Promise<AreaAccess> {
    const { access } = await accounts.getAccess(user, accountId);

    if (!allows(access[AreaEnum.DOCUMENTS], 'read')) {
      throw new DocumentError('forbidden');
    }

    return access;
  }

  function requireRecordAccess(
    access: AreaAccess,
    recordType: DocumentRecordType,
    operation: DocumentOperation,
  ): void {
    if (!allowsDocument(access, RECORD_AREAS[recordType], operation)) {
      throw new DocumentError('forbidden');
    }
  }

  /**
   * A document whose record the member may not see is reported as missing, so
   * that its existence is not revealed.
   */
  async function visible(
    user: AuthenticatedUser,
    accountId: string,
    documentId: string,
    operation: DocumentOperation,
  ): Promise<{ access: AreaAccess; record: DocumentRecord }> {
    const access = await accessOf(user, accountId);

    const record = await repository.find(accountId, documentId);

    if (!record || !allowsDocument(access, RECORD_AREAS[record.recordType], 'read')) {
      throw new DocumentError('not_found');
    }

    requireRecordAccess(access, record.recordType, operation);

    return { access, record };
  }

  async function scan(activeScanner: MalwareScanner, content: Uint8Array): Promise<ScanVerdict> {
    try {
      return await activeScanner.scan(content);
    } catch {
      throw new DocumentError('scan_failed');
    }
  }

  /**
   * Uploads at the same moment can pass together and exceed the limit by their own size, so a
   * limit is set below the space that is really available.
   */
  async function requireSpace(bytes: number): Promise<void> {
    if (maximumStoredBytes === null) return;

    if ((await repository.storedBytes()) + bytes > maximumStoredBytes) {
      throw new DocumentError('storage_full');
    }
  }

  return {
    async content(user, accountId, documentId) {
      const { record } = await visible(user, accountId, documentId, 'read');

      const content = await fileStorage.open(record.storageKey);

      if (!content) throw new Error('The stored file of a document is missing');

      return { content, document: toDocument(record) };
    },

    async get(user, accountId, documentId) {
      const { record } = await visible(user, accountId, documentId, 'read');

      return toDocument(record);
    },

    async list(user, accountId, filter, { cursor, limit }) {
      const access = await accessOf(user, accountId);

      const visibleTypes = DOCUMENT_RECORD_TYPES.filter((type) =>
        allowsDocument(access, RECORD_AREAS[type], 'read'),
      );

      const after = cursor === null ? null : await repository.findPosition(accountId, cursor);

      // A document the member may not see is as unknown as one that does not exist.
      if (cursor !== null && (after === null || !visibleTypes.includes(after.recordType))) {
        throw new DocumentError('invalid_cursor');
      }

      const recordTypes = visibleTypes.filter(
        (type) => filter.recordType === null || filter.recordType === type,
      );

      if (recordTypes.length === 0) return { documents: [], nextCursor: null };

      // One more than the page shows whether another page follows.
      const records = await repository.list(accountId, {
        after,
        limit: limit + 1,
        recordId: filter.recordId,
        recordTypes,
      });

      const page = records.slice(0, limit);

      return {
        documents: page.map(toDocument),
        nextCursor: records.length > limit ? page[page.length - 1].id : null,
      };
    },

    async remove(user, accountId, documentId) {
      const { record } = await visible(user, accountId, documentId, 'delete');

      const deleted = await repository.softDelete(
        newDeletion(
          {
            accountId,
            area: AreaEnum.DOCUMENTS,
            associatedArea: RECORD_AREAS[record.recordType],
            label: record.name,
            parent: {
              resourceId: record.recordId,
              resourceType: record.recordType,
            },
            resourceId: record.id,
            resourceType: ActivityResourceEnum.DOCUMENT,
          },
          user.userId,
          secrets.createId(),
          clock.now(),
        ),
      );

      if (!deleted) throw new DocumentError('not_found');
    },

    async status(user, accountId) {
      await accessOf(user, accountId);

      const usage = await repository.usage(accountId);

      return {
        documentCount: usage.activeDocuments,
        uploadsAvailable: scanner !== null,
        usedBytes: usage.storedBytes,
      };
    },

    async update(user, accountId, documentId, changes) {
      const { access, record } = await visible(user, accountId, documentId, 'change');

      const target = changes.record ?? record;

      requireRecordAccess(access, target.recordType, 'change');

      if (
        changes.record &&
        !(await repository.recordExists(accountId, target.recordType, target.recordId))
      ) {
        throw new DocumentError('record_not_found');
      }

      const now = clock.now().toISOString();

      const stays = target.recordId === record.recordId && target.recordType === record.recordType;

      const next: DocumentRecord = {
        ...record,
        // Under another record it is no longer a letter of the contract it leaves.
        letterType: stays ? record.letterType : null,
        name: changes.name ?? record.name,
        rentChangeId: stays ? record.rentChangeId : null,
        recordId: target.recordId,
        recordType: target.recordType,
        updatedAt: now,
      };

      const updated = await repository.update(
        next,
        activity(next, ActivityActionEnum.UPDATED, user.userId, secrets.createId(), now),
      );

      if (!updated) {
        throw new DocumentError(changes.record ? 'record_not_found' : 'not_found');
      }

      return toDocument(next);
    },

    async upload(user, accountId, document) {
      const access = await accessOf(user, accountId);

      requireRecordAccess(access, document.recordType, 'change');

      if (!scanner) throw new DocumentError('uploads_unavailable');

      const { content } = document;

      if (content.byteLength === 0) throw new DocumentError('invalid_content');

      if (!isAcceptedSize(content.byteLength)) {
        throw new DocumentError('too_large');
      }

      if (detectMediaType(content) !== document.mediaType) {
        throw new DocumentError('invalid_content');
      }

      const exists = await repository.recordExists(
        accountId,
        document.recordType,
        document.recordId,
      );

      if (!exists) throw new DocumentError('record_not_found');

      if (document.letterType && !(await repository.letterExists(accountId, document))) {
        throw new DocumentError('letter_not_found');
      }

      await requireSpace(content.byteLength);

      if ((await scan(scanner, content)) !== CLEAN_VERDICT) {
        throw new DocumentError('file_rejected');
      }

      const id = secrets.createId();

      const now = clock.now().toISOString();

      const record: DocumentRecord = {
        accountId,
        createdAt: now,
        id,
        letterType: document.letterType,
        mediaType: document.mediaType,
        name: document.name,
        recordId: document.recordId,
        recordType: document.recordType,
        rentChangeId: document.rentChangeId,
        scannedAt: now,
        sizeBytes: content.byteLength,
        storageKey: storageKey(accountId, id),
        updatedAt: now,
        uploadedByUserId: user.userId,
      };

      // The file is stored only after a clean result, so nothing unchecked is ever kept.
      await fileStorage.put(record.storageKey, content);

      let inserted = false;

      try {
        inserted = await repository.insert(
          record,
          activity(record, ActivityActionEnum.CREATED, user.userId, secrets.createId(), now),
        );
      } finally {
        if (!inserted) await fileStorage.delete(record.storageKey);
      }

      if (!inserted) throw new DocumentError('record_not_found');

      return toDocument(record);
    },
  };
}
