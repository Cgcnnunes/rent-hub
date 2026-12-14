import type {
  DocumentLetterType,
  DocumentMediaType,
  DocumentRecordType,
} from '@rent-hub/contracts';

import type { ActivityRecord } from '../index.ts';
import type { Deletion } from '../lifecycle/index.ts';

/** The record a document belongs to, and the letter of that contract that it is, if any. */
export interface DocumentTarget {
  letterType: DocumentLetterType | null;
  recordId: string;
  recordType: DocumentRecordType;
  // Set for the letter of a rent change, and only for it.
  rentChangeId: string | null;
}

export interface DocumentRecord extends DocumentTarget {
  accountId: string;
  createdAt: string;
  id: string;
  mediaType: DocumentMediaType;
  name: string;
  scannedAt: string;
  sizeBytes: number;
  storageKey: string;
  updatedAt: string;
  uploadedByUserId: string;
}

/** Where a document stands in the list, which is ordered by creation and then identifier. */
export interface DocumentPosition {
  createdAt: string;
  id: string;
  recordType: DocumentRecordType;
}

export interface DocumentFilter {
  // Only documents that come after this one in the list.
  after: DocumentPosition | null;
  limit: number;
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

  /** Also finds a deleted document, so that a page can follow one deleted in the meantime. */
  findPosition(accountId: string, id: string): Promise<DocumentPosition | null>;

  // Refused when the record it belongs to, or what its letter announced, no longer exists.
  insert(record: DocumentRecord, activity: ActivityRecord): Promise<boolean>;

  list(accountId: string, filter: DocumentFilter): Promise<DocumentRecord[]>;

  recordExists(
    accountId: string,
    recordType: DocumentRecordType,
    recordId: string,
  ): Promise<boolean>;

  /** Whether a letter's non-renewal or rent change is there, in the contract it belongs to. */
  letterExists(accountId: string, target: DocumentTarget): Promise<boolean>;

  softDelete(deletion: Deletion): Promise<boolean>;

  /** The bytes of every stored file of every account, deleted documents included until they are purged. */
  storedBytes(): Promise<number>;

  // Refused when the document was deleted or its record no longer exists.
  update(record: DocumentRecord, activity: ActivityRecord): Promise<boolean>;

  usage(accountId: string): Promise<DocumentUsage>;
}
