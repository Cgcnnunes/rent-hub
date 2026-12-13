import type { DocumentMediaType, DocumentRecordType } from '@rent-hub/contracts';

import type { ActivityRecord } from '../index.ts';
import type { Deletion } from '../lifecycle/index.ts';

export interface DocumentRecord {
  accountId: string;
  createdAt: string;
  id: string;
  mediaType: DocumentMediaType;
  name: string;
  recordId: string;
  recordType: DocumentRecordType;
  scannedAt: string;
  sizeBytes: number;
  storageKey: string;
  updatedAt: string;
  uploadedByUserId: string;
}

export interface DocumentFilter {
  recordId: string | null;
  // Only documents of these record types are returned.
  recordTypes: DocumentRecordType[];
}

export interface DocumentUsage {
  activeDocuments: number;
  storedBytes: number;
}

/** Tells whether a record still has documents that are not deleted. */
export interface DocumentAttachments {
  hasActive(accountId: string, recordType: DocumentRecordType, recordId: string): Promise<boolean>;
}

export interface DocumentRepository extends DocumentAttachments {
  find(accountId: string, id: string): Promise<DocumentRecord | null>;

  // Refused when the record it belongs to no longer exists.
  insert(record: DocumentRecord, activity: ActivityRecord): Promise<boolean>;

  list(accountId: string, filter: DocumentFilter): Promise<DocumentRecord[]>;

  recordExists(
    accountId: string,
    recordType: DocumentRecordType,
    recordId: string,
  ): Promise<boolean>;

  softDelete(deletion: Deletion): Promise<boolean>;

  /** The bytes of every stored file of every account, deleted documents included until they are purged. */
  storedBytes(): Promise<number>;

  // Refused when the document was deleted or its record no longer exists.
  update(record: DocumentRecord, activity: ActivityRecord): Promise<boolean>;

  usage(accountId: string): Promise<DocumentUsage>;
}
