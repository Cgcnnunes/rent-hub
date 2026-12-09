import type { DocumentRecordType } from '@rent-hub/contracts';
import { ActivityResourceEnum } from '@rent-hub/contracts';

import type {
  DocumentRecord,
  DocumentRepository,
} from '../../application/documents/ports.ts';
import {
  isDocumentMediaType,
  isDocumentRecordType,
} from '../../domain/documents.ts';
import { activityInsert } from './sql-activity.ts';
import type { SqlCondition } from './sql-activity.ts';
import { numberColumn, textColumn } from './sql-database.ts';
import type { SqlDatabase, SqlRow, SqlStatement } from './sql-database.ts';
import {
  OBJECT_KEY_COLUMN,
  softDeleteStatements,
} from './sql-lifecycle-repository.ts';
import type { SqlResourceLifecycle } from './sql-lifecycle-repository.ts';

const RECORD_TABLES: Record<DocumentRecordType, string> = {
  contract: 'contracts',
  expense: 'expenses',
  maintenance: 'maintenance',
  property: 'properties',
  tenant: 'tenants',
};

const DOCUMENT_COLUMNS = `
  SELECT id, account_id, record_type, record_id, name, media_type, size_bytes,
    storage_key, scanned_at, uploaded_by_user_id, created_at, updated_at
  FROM documents
`;

const DOCUMENT_MATCH_SQL = 'account_id = ? AND id = ?';

const ACTIVE_DOCUMENT_SQL = `${DOCUMENT_MATCH_SQL} AND deleted_at IS NULL`;

const SELECT_DOCUMENT_SQL = `${DOCUMENT_COLUMNS} WHERE ${ACTIVE_DOCUMENT_SQL}`;

const LIST_ORDER_SQL = 'ORDER BY created_at DESC, id';

const RECORD_ID_SQL = 'AND record_id = ?';

const ATTACHED_SQL =
  'account_id = ? AND record_type = ? AND record_id = ? AND deleted_at IS NULL';

const SELECT_ATTACHED_SQL = `SELECT EXISTS (SELECT 1 FROM documents WHERE ${ATTACHED_SQL}) AS found`;

const INSERT_DOCUMENT_SQL = `
  INSERT INTO documents
    (id, account_id, record_type, record_id, name, media_type, size_bytes,
     storage_key, scanned_at, uploaded_by_user_id, created_at, updated_at)
  SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
  WHERE
`;

const UPDATE_DOCUMENT_SQL = `
  UPDATE documents SET name = ?, record_type = ?, record_id = ?, updated_at = ?
  WHERE ${ACTIVE_DOCUMENT_SQL} AND
`;

const DELETE_DOCUMENT_SQL = `UPDATE documents SET deleted_at = ? WHERE ${ACTIVE_DOCUMENT_SQL}`;

const RESTORE_DOCUMENT_SQL = `UPDATE documents SET deleted_at = NULL WHERE ${DOCUMENT_MATCH_SQL} AND`;

const PURGE_DOCUMENT_SQL = `DELETE FROM documents WHERE ${DOCUMENT_MATCH_SQL} AND`;

const SELECT_OBJECT_KEY_SQL = `SELECT storage_key AS ${OBJECT_KEY_COLUMN} FROM documents WHERE ${DOCUMENT_MATCH_SQL}`;

const SELECT_USAGE_SQL = `
  SELECT
    COALESCE(SUM(CASE WHEN deleted_at IS NULL THEN 1 ELSE 0 END), 0) AS active_documents,
    COALESCE(SUM(size_bytes), 0) AS stored_bytes
  FROM documents WHERE account_id = ?
`;

const PLACEHOLDER = '?';

const LIST_SEPARATOR = ', ';

const AND_SEPARATOR = ' AND ';

const TRUE_FLAG = 1;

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

function documentActive(accountId: string, id: string): SqlCondition {
  return {
    sql: `EXISTS (SELECT 1 FROM documents WHERE ${ACTIVE_DOCUMENT_SQL})`,
    values: [accountId, id],
  };
}

function both(first: SqlCondition, second: SqlCondition): SqlCondition {
  return {
    sql: [first.sql, second.sql].join(AND_SEPARATOR),
    values: [...first.values, ...second.values],
  };
}

function toRecord(row: SqlRow): DocumentRecord {
  const mediaType = textColumn(row, 'media_type');

  const recordType = textColumn(row, 'record_type');

  if (!isDocumentMediaType(mediaType) || !isDocumentRecordType(recordType)) {
    throw new Error('Unexpected stored document value');
  }

  return {
    accountId: textColumn(row, 'account_id'),
    createdAt: textColumn(row, 'created_at'),
    id: textColumn(row, 'id'),
    mediaType,
    name: textColumn(row, 'name'),
    recordId: textColumn(row, 'record_id'),
    recordType,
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
      conditional(
        PURGE_DOCUMENT_SQL,
        [item.accountId, item.resourceId],
        condition,
      ),
    ],
    resourceType: ActivityResourceEnum.DOCUMENT,
    restore: (item, condition) => [
      conditional(
        RESTORE_DOCUMENT_SQL,
        [item.accountId, item.resourceId],
        condition,
      ),
    ],
  },
];

export function createSqlDocumentRepository(
  database: SqlDatabase,
): DocumentRepository {
  async function changedLast(statements: SqlStatement[]): Promise<boolean> {
    const changes = await database.batch(statements);

    return changes[changes.length - 1] === 1;
  }

  async function found(statement: SqlStatement): Promise<boolean> {
    const rows = await database.query(statement);

    return numberColumn(rows[0], 'found') === TRUE_FLAG;
  }

  return {
    async find(accountId, id) {
      const rows = await database.query({
        sql: SELECT_DOCUMENT_SQL,
        values: [accountId, id],
      });

      return rows.length > 0 ? toRecord(rows[0]) : null;
    },

    hasActive(accountId, recordType, recordId) {
      return found({
        sql: SELECT_ATTACHED_SQL,
        values: [accountId, recordType, recordId],
      });
    },

    insert(record, activity) {
      const condition = recordPresent(
        record.accountId,
        record.recordType,
        record.recordId,
      );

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
          ],
          condition,
        ),
      ]);
    },

    async list(accountId, filter) {
      const types = filter.recordTypes.map(() => PLACEHOLDER);

      const rows = await database.query({
        sql: `
          ${DOCUMENT_COLUMNS}
          WHERE account_id = ? AND deleted_at IS NULL
            AND record_type IN (${types.join(LIST_SEPARATOR)})
            ${filter.recordId === null ? '' : RECORD_ID_SQL}
          ${LIST_ORDER_SQL}
        `,
        values: [
          accountId,
          ...filter.recordTypes,
          ...(filter.recordId === null ? [] : [filter.recordId]),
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
        ...softDeleteStatements(
          item,
          activity,
          documentActive(item.accountId, item.resourceId),
        ),
        {
          sql: DELETE_DOCUMENT_SQL,
          values: [item.deletedAt, item.accountId, item.resourceId],
        },
      ]);
    },

    update(record, activity) {
      const present = recordPresent(
        record.accountId,
        record.recordType,
        record.recordId,
      );

      return changedLast([
        activityInsert(
          activity,
          both(documentActive(record.accountId, record.id), present),
        ),
        conditional(
          UPDATE_DOCUMENT_SQL,
          [
            record.name,
            record.recordType,
            record.recordId,
            record.updatedAt,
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
