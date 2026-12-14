import type { DocumentLetterType, DocumentRecordType } from '@rent-hub/contracts';
import { ActivityResourceEnum, DocumentLetterTypeEnum } from '@rent-hub/contracts';

import type {
  DocumentRecord,
  DocumentRepository,
  DocumentTarget,
} from '../../application/documents/index.ts';
import {
  isDocumentLetterType,
  isDocumentMediaType,
  isDocumentRecordType,
} from '../../domain/index.ts';
import { ALWAYS, activityInsert, allConditions, lastStatementChanged } from './sql-activity.ts';
import type { SqlCondition } from './sql-activity.ts';
import { numberColumn, optionalTextColumn, textColumn } from './sql-database.ts';
import type { SqlDatabase, SqlRow, SqlStatement } from './sql-database.ts';
import { OBJECT_KEY_COLUMN, softDeleteStatements } from './sql-lifecycle-repository.ts';
import type { SqlResourceLifecycle } from './sql-lifecycle-repository.ts';
import { SQL_TRUE, SqlFragmentEnum } from './sql-text.ts';

const RECORD_TABLES: Record<DocumentRecordType, string> = {
  contract: 'contracts',
  expense: 'expenses',
  maintenance: 'maintenance',
  property: 'properties',
  tenant: 'tenants',
};

const DOCUMENT_COLUMNS = `
  SELECT id, account_id, record_type, record_id, name, media_type, size_bytes,
    storage_key, scanned_at, uploaded_by_user_id, created_at, updated_at, letter_type,
    rent_change_id
  FROM documents
`;

const ACTIVE_DOCUMENT_SQL = `${SqlFragmentEnum.RECORD_MATCH} AND deleted_at IS NULL`;

const SELECT_DOCUMENT_SQL = `${DOCUMENT_COLUMNS} WHERE ${ACTIVE_DOCUMENT_SQL}`;

const LIST_ORDER_SQL = 'ORDER BY created_at DESC, id';

const RECORD_ID_SQL = 'AND record_id = ?';

// The documents that follow one in LIST_ORDER_SQL.
const AFTER_SQL = 'AND (created_at < ? OR (created_at = ? AND id > ?))';

const SELECT_POSITION_SQL = `SELECT id, record_type, created_at FROM documents WHERE ${SqlFragmentEnum.RECORD_MATCH}`;

const ATTACHED_SQL = 'account_id = ? AND record_type = ? AND record_id = ? AND deleted_at IS NULL';

const SELECT_ATTACHED_SQL = `SELECT EXISTS (SELECT 1 FROM documents WHERE ${ATTACHED_SQL}) AS found`;

const INSERT_DOCUMENT_SQL = `
  INSERT INTO documents
    (id, account_id, record_type, record_id, name, media_type, size_bytes,
     storage_key, scanned_at, uploaded_by_user_id, created_at, updated_at, letter_type,
     rent_change_id)
  SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
  WHERE
`;

const UPDATE_DOCUMENT_SQL = `
  UPDATE documents SET name = ?, record_type = ?, record_id = ?, updated_at = ?,
    letter_type = ?, rent_change_id = ?
  WHERE ${ACTIVE_DOCUMENT_SQL} AND
`;

const RELEASE_LETTERS_SQL = `
  UPDATE documents SET letter_type = NULL, rent_change_id = NULL
  WHERE account_id = ? AND record_type = 'contract' AND record_id = ? AND letter_type = ? AND
`;

const DELETE_DOCUMENT_SQL = `UPDATE documents SET deleted_at = ? WHERE ${ACTIVE_DOCUMENT_SQL}`;

const RESTORE_DOCUMENT_SQL = `UPDATE documents SET deleted_at = NULL WHERE ${SqlFragmentEnum.RECORD_MATCH} AND`;

const PURGE_DOCUMENT_SQL = `DELETE FROM documents WHERE ${SqlFragmentEnum.RECORD_MATCH} AND`;

const SELECT_OBJECT_KEY_SQL = `SELECT storage_key AS ${OBJECT_KEY_COLUMN} FROM documents WHERE ${SqlFragmentEnum.RECORD_MATCH}`;

const SELECT_USAGE_SQL = `
  SELECT
    COALESCE(SUM(CASE WHEN deleted_at IS NULL THEN 1 ELSE 0 END), 0) AS active_documents,
    COALESCE(SUM(size_bytes), 0) AS stored_bytes
  FROM documents WHERE account_id = ?
`;

const SELECT_STORED_BYTES_SQL =
  'SELECT COALESCE(SUM(size_bytes), 0) AS stored_bytes FROM documents';

/**
 * Holds only while the record has no document that is not deleted. Each record
 * type adds it to its own deletion so that a document attached at the same
 * moment still stops the deletion.
 */
export function noAttachedDocuments(
  accountId: string,
  recordType: DocumentRecordType,
  recordId: string,
): SqlCondition {
  return {
    sql: `NOT EXISTS (SELECT 1 FROM documents WHERE ${ATTACHED_SQL})`,
    values: [accountId, recordType, recordId],
  };
}

function recordPresent(
  accountId: string,
  recordType: DocumentRecordType,
  recordId: string,
): SqlCondition {
  return {
    sql: `EXISTS (
      SELECT 1 FROM ${RECORD_TABLES[recordType]}
      WHERE account_id = ? AND id = ? AND deleted_at IS NULL
    )`,
    values: [accountId, recordId],
  };
}

const NON_RENEWAL_PRESENT_SQL = `EXISTS (
  SELECT 1 FROM contracts
  WHERE account_id = ? AND id = ? AND non_renewal_notice_date IS NOT NULL AND deleted_at IS NULL
)`;

const RENT_CHANGE_PRESENT_SQL = `EXISTS (
  SELECT 1 FROM rent_changes WHERE account_id = ? AND contract_id = ? AND id = ?
)`;

/** Holds while what the letter announced is there; always for a document that is no letter. */
function letterPresent(accountId: string, target: DocumentTarget): SqlCondition {
  const { letterType, recordId, rentChangeId } = target;

  if (letterType === null) return ALWAYS;

  return letterType === DocumentLetterTypeEnum.NON_RENEWAL
    ? { sql: NON_RENEWAL_PRESENT_SQL, values: [accountId, recordId] }
    : { sql: RENT_CHANGE_PRESENT_SQL, values: [accountId, recordId, rentChangeId] };
}

/**
 * Turns the letters of a contract of one kind into ordinary documents, deleted ones included, once
 * what they announced is taken back.
 */
export function releaseLetters(
  accountId: string,
  contractId: string,
  letterType: DocumentLetterType,
  condition: SqlCondition,
): SqlStatement {
  return conditional(RELEASE_LETTERS_SQL, [accountId, contractId, letterType], condition);
}

function documentActive(accountId: string, id: string): SqlCondition {
  return {
    sql: `EXISTS (SELECT 1 FROM documents WHERE ${ACTIVE_DOCUMENT_SQL})`,
    values: [accountId, id],
  };
}

const UNEXPECTED_VALUE_MESSAGE = 'Unexpected stored document value';

function recordTypeColumn(row: SqlRow): DocumentRecordType {
  const recordType = textColumn(row, 'record_type');

  if (!isDocumentRecordType(recordType)) throw new Error(UNEXPECTED_VALUE_MESSAGE);

  return recordType;
}

function letterTypeColumn(row: SqlRow): DocumentLetterType | null {
  const letterType = optionalTextColumn(row, 'letter_type');

  if (letterType !== null && !isDocumentLetterType(letterType)) {
    throw new Error(UNEXPECTED_VALUE_MESSAGE);
  }

  return letterType;
}

function toRecord(row: SqlRow): DocumentRecord {
  const mediaType = textColumn(row, 'media_type');

  if (!isDocumentMediaType(mediaType)) throw new Error(UNEXPECTED_VALUE_MESSAGE);

  return {
    accountId: textColumn(row, 'account_id'),
    createdAt: textColumn(row, 'created_at'),
    id: textColumn(row, 'id'),
    letterType: letterTypeColumn(row),
    mediaType,
    name: textColumn(row, 'name'),
    recordId: textColumn(row, 'record_id'),
    recordType: recordTypeColumn(row),
    rentChangeId: optionalTextColumn(row, 'rent_change_id'),
    scannedAt: textColumn(row, 'scanned_at'),
    sizeBytes: numberColumn(row, 'size_bytes'),
    storageKey: textColumn(row, 'storage_key'),
    updatedAt: textColumn(row, 'updated_at'),
    uploadedByUserId: textColumn(row, 'uploaded_by_user_id'),
  };
}

function conditional(
  sql: string,
  values: SqlStatement['values'],
  condition: SqlCondition,
): SqlStatement {
  return {
    sql: `${sql} ${condition.sql}`,
    values: [...values, ...condition.values],
  };
}

export const DOCUMENT_LIFECYCLES: SqlResourceLifecycle[] = [
  {
    objectKeys: (item) => ({
      sql: SELECT_OBJECT_KEY_SQL,
      values: [item.accountId, item.resourceId],
    }),
    purge: (item, condition) => [
      conditional(PURGE_DOCUMENT_SQL, [item.accountId, item.resourceId], condition),
    ],
    resourceType: ActivityResourceEnum.DOCUMENT,
    restore: (item, condition) => [
      conditional(RESTORE_DOCUMENT_SQL, [item.accountId, item.resourceId], condition),
    ],
  },
];

export function createSqlDocumentRepository(database: SqlDatabase): DocumentRepository {
  const changedLast = (statements: SqlStatement[]): Promise<boolean> =>
    lastStatementChanged(database, statements);

  async function found(statement: SqlStatement): Promise<boolean> {
    const rows = await database.query(statement);

    return numberColumn(rows[0], 'found') === SQL_TRUE;
  }

  return {
    async find(accountId, id) {
      const rows = await database.query({
        sql: SELECT_DOCUMENT_SQL,
        values: [accountId, id],
      });

      return rows.length > 0 ? toRecord(rows[0]) : null;
    },

    async findPosition(accountId, id) {
      const rows = await database.query({ sql: SELECT_POSITION_SQL, values: [accountId, id] });

      return rows.length > 0
        ? {
            createdAt: textColumn(rows[0], 'created_at'),
            id: textColumn(rows[0], 'id'),
            recordType: recordTypeColumn(rows[0]),
          }
        : null;
    },

    hasActive(accountId, recordType, recordId) {
      return found({
        sql: SELECT_ATTACHED_SQL,
        values: [accountId, recordType, recordId],
      });
    },

    insert(record, activity) {
      const condition = allConditions([
        recordPresent(record.accountId, record.recordType, record.recordId),
        letterPresent(record.accountId, record),
      ]);

      return changedLast([
        activityInsert(activity, condition),
        conditional(
          INSERT_DOCUMENT_SQL,
          [
            record.id,
            record.accountId,
            record.recordType,
            record.recordId,
            record.name,
            record.mediaType,
            record.sizeBytes,
            record.storageKey,
            record.scannedAt,
            record.uploadedByUserId,
            record.createdAt,
            record.updatedAt,
            record.letterType,
            record.rentChangeId,
          ],
          condition,
        ),
      ]);
    },

    letterExists(accountId, target) {
      const condition = letterPresent(accountId, target);

      return found({ sql: `SELECT ${condition.sql} AS found`, values: condition.values });
    },

    async list(accountId, filter) {
      const { after } = filter;

      const types = filter.recordTypes.map(() => SqlFragmentEnum.PLACEHOLDER);

      const rows = await database.query({
        sql: `
          ${DOCUMENT_COLUMNS}
          WHERE account_id = ? AND deleted_at IS NULL
            AND record_type IN (${types.join(SqlFragmentEnum.LIST_SEPARATOR)})
            ${filter.recordId === null ? '' : RECORD_ID_SQL}
            ${after === null ? '' : AFTER_SQL}
          ${LIST_ORDER_SQL}
          LIMIT ?
        `,
        values: [
          accountId,
          ...filter.recordTypes,
          ...(filter.recordId === null ? [] : [filter.recordId]),
          ...(after === null ? [] : [after.createdAt, after.createdAt, after.id]),
          filter.limit,
        ],
      });

      return rows.map(toRecord);
    },

    recordExists(accountId, recordType, recordId) {
      const condition = recordPresent(accountId, recordType, recordId);

      return found({
        sql: `SELECT ${condition.sql} AS found`,
        values: condition.values,
      });
    },

    softDelete(deletion) {
      const { activity, item } = deletion;

      return changedLast([
        ...softDeleteStatements(item, activity, documentActive(item.accountId, item.resourceId)),
        {
          sql: DELETE_DOCUMENT_SQL,
          values: [item.deletedAt, item.accountId, item.resourceId],
        },
      ]);
    },

    async storedBytes() {
      const rows = await database.query({ sql: SELECT_STORED_BYTES_SQL, values: [] });

      return numberColumn(rows[0], 'stored_bytes');
    },

    update(record, activity) {
      const present = recordPresent(record.accountId, record.recordType, record.recordId);

      return changedLast([
        activityInsert(
          activity,
          allConditions([documentActive(record.accountId, record.id), present]),
        ),
        conditional(
          UPDATE_DOCUMENT_SQL,
          [
            record.name,
            record.recordType,
            record.recordId,
            record.updatedAt,
            record.letterType,
            record.rentChangeId,
            record.accountId,
            record.id,
          ],
          present,
        ),
      ]);
    },

    async usage(accountId) {
      const rows = await database.query({
        sql: SELECT_USAGE_SQL,
        values: [accountId],
      });

      return {
        activeDocuments: numberColumn(rows[0], 'active_documents'),
        storedBytes: numberColumn(rows[0], 'stored_bytes'),
      };
    },
  };
}
