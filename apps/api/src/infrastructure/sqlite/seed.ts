import { readFileSync } from 'node:fs';
import type { DatabaseSync } from 'node:sqlite';

export function loadSeed(): string {
  return readFileSync(
    new URL('../../../seeds/local.sql', import.meta.url),
    'utf8',
  ).replace(/\r\n/g, '\n');
}

export function applySeed(database: DatabaseSync, sql: string): void {
  database.exec('PRAGMA foreign_keys = ON');
  database.exec('BEGIN IMMEDIATE');

  try {
    database.exec(sql);
    database.exec('COMMIT');
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }
}
