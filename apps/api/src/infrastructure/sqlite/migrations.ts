import { createHash } from 'node:crypto';
import { readdirSync } from 'node:fs';
import type { DatabaseSync } from 'node:sqlite';

import { readSqlFile } from './text.ts';
import { runInTransaction } from './transaction.ts';

const CHECKSUM_ALGORITHM = 'sha256';

const CHECKSUM_ENCODING = 'hex';

const MIGRATIONS_DIRECTORY = new URL('../../../migrations/', import.meta.url);

const MIGRATION_NAME_PATTERN = /^(\d{4})_[a-z0-9_]+\.sql$/;

const CREATE_LEDGER_SQL = `
  CREATE TABLE IF NOT EXISTS schema_migrations (
    name TEXT PRIMARY KEY NOT NULL,
    checksum TEXT NOT NULL
  )
`;

const SELECT_APPLIED_SQL =
  'SELECT name, checksum FROM schema_migrations ORDER BY name';

const INSERT_APPLIED_SQL =
  'INSERT INTO schema_migrations (name, checksum) VALUES (?, ?)';

export interface Migration {
  name: string;
  sql: string;
  checksum: string;
}

export function loadMigrations(): Migration[] {
  const names = readdirSync(MIGRATIONS_DIRECTORY).sort();

  const numbers = new Set<string>();

  return names.map((name) => {
    const match = MIGRATION_NAME_PATTERN.exec(name);

    if (!match || numbers.has(match[1])) {
      throw new Error(`Invalid or duplicate migration name: ${name}`);
    }

    numbers.add(match[1]);

    const sql = readSqlFile(new URL(name, MIGRATIONS_DIRECTORY));

    return {
      checksum: createHash(CHECKSUM_ALGORITHM)
        .update(sql)
        .digest(CHECKSUM_ENCODING),
      name,
      sql,
    };
  });
}

export function applyMigrations(
  database: DatabaseSync,
  migrations: Migration[],
): void {
  runInTransaction(database, () => {
    database.exec(CREATE_LEDGER_SQL);

    const applied = database.prepare(SELECT_APPLIED_SQL).all();

    for (const [index, row] of applied.entries()) {
      const migration = migrations[index];

      if (
        !migration ||
        row.name !== migration.name ||
        row.checksum !== migration.checksum
      ) {
        throw new Error(
          `Applied migration is missing, reordered, or changed: ${String(row.name)}`,
        );
      }
    }

    const insert = database.prepare(INSERT_APPLIED_SQL);

    for (const migration of migrations.slice(applied.length)) {
      database.exec(migration.sql);

      insert.run(migration.name, migration.checksum);
    }
  });
}
