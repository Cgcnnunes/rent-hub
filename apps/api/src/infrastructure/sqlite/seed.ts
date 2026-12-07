import type { DatabaseSync } from 'node:sqlite';

import { readSqlFile } from './text.ts';
import { runInTransaction } from './transaction.ts';

const SEED_FILE = new URL('../../../seeds/local.sql', import.meta.url);

export function loadSeed(): string {
  return readSqlFile(SEED_FILE);
}

export function applySeed(database: DatabaseSync, sql: string): void {
  runInTransaction(database, () => {
    database.exec(sql);
  });
}
