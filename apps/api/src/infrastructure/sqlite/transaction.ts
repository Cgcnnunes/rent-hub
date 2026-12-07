import type { DatabaseSync } from 'node:sqlite';

const BEGIN_SQL = 'BEGIN IMMEDIATE';

const COMMIT_SQL = 'COMMIT';

const ENABLE_FOREIGN_KEYS_SQL = 'PRAGMA foreign_keys = ON';

const ROLLBACK_SQL = 'ROLLBACK';

export function runInTransaction(
  database: DatabaseSync,
  run: () => void,
): void {
  database.exec(ENABLE_FOREIGN_KEYS_SQL);

  database.exec(BEGIN_SQL);

  try {
    run();

    database.exec(COMMIT_SQL);
  } catch (error) {
    database.exec(ROLLBACK_SQL);

    throw error;
  }
}
