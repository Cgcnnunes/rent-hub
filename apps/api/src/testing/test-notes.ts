import { newDeletion } from '../application/lifecycle/lifecycle-service.ts';
import type { ResourceKey } from '../application/lifecycle/ports.ts';
import type { Area } from '../domain/access.ts';
import type { SqlDatabase } from '../infrastructure/sql/sql-database.ts';
import {
  OBJECT_KEY_COLUMN,
  softDeleteStatements,
} from '../infrastructure/sql/sql-lifecycle-repository.ts';
import type { SqlResourceLifecycle } from '../infrastructure/sql/sql-lifecycle-repository.ts';

export const TEST_NOTE_TYPE = 'test_note';

export const CREATE_TEST_NOTES_SQL = `
  CREATE TABLE test_notes (
    account_id TEXT NOT NULL,
    id TEXT NOT NULL,
    object_key TEXT,
    deleted_at TEXT,
    PRIMARY KEY (account_id, id)
  )
`;

const INSERT_NOTE_SQL =
  'INSERT INTO test_notes (account_id, id, object_key, deleted_at) VALUES (?, ?, ?, ?)';

export interface TestNote {
  accountId: string;
  area: Area;
  associatedArea?: Area;
  deletedAt: Date;
  deletedByUserId: string;
  id: string;
  objectKey?: string;
  parent?: ResourceKey;
}

export const TEST_NOTE_LIFECYCLE: SqlResourceLifecycle = {
  objectKeys: (item) => ({
    sql: `SELECT ${OBJECT_KEY_COLUMN} FROM test_notes WHERE account_id = ? AND id = ? AND object_key IS NOT NULL`,
    values: [item.accountId, item.resourceId],
  }),

  purge: (item, condition) => [
    {
      sql: `DELETE FROM test_notes WHERE account_id = ? AND id = ? AND ${condition.sql}`,
      values: [item.accountId, item.resourceId, ...condition.values],
    },
  ],

  resourceType: TEST_NOTE_TYPE,

  restore: (item, condition) => [
    {
      sql: `UPDATE test_notes SET deleted_at = NULL WHERE account_id = ? AND id = ? AND ${condition.sql}`,
      values: [item.accountId, item.resourceId, ...condition.values],
    },
  ],
};

export async function deleteTestNote(
  database: SqlDatabase,
  note: TestNote,
): Promise<void> {
  const { activity, item } = newDeletion(
    {
      accountId: note.accountId,
      area: note.area,
      associatedArea: note.associatedArea ?? null,
      label: `Note ${note.id}`,
      parent: note.parent ?? null,
      resourceId: note.id,
      resourceType: TEST_NOTE_TYPE,
    },
    note.deletedByUserId,
    `activity-${note.id}`,
    note.deletedAt,
  );

  await database.batch([
    {
      sql: INSERT_NOTE_SQL,
      values: [note.accountId, note.id, note.objectKey ?? null, item.deletedAt],
    },
    ...softDeleteStatements(item, activity),
  ]);
}
