import type { D1DatabaseLike } from '../infrastructure/sql/d1-database.ts';
import { loadMigrations } from '../infrastructure/sqlite/migrations.ts';

const STATEMENT_SEPARATOR = ';';

export function sqlStatements(sql: string): string[] {
  return sql
    .split(STATEMENT_SEPARATOR)
    .map((statement) => statement.trim())
    .filter(Boolean);
}

export async function applyMigrationsToD1(
  database: D1DatabaseLike,
): Promise<void> {
  for (const migration of loadMigrations()) {
    await database.batch(
      sqlStatements(migration.sql).map((statement) =>
        database.prepare(statement),
      ),
    );
  }
}
