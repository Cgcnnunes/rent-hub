import { isSqlRow } from './sql-database.ts';
import type { SqlDatabase, SqlStatement } from './sql-database.ts';

export interface D1StatementLike {
  all(): Promise<{ results: unknown[] }>;

  bind(...values: unknown[]): D1StatementLike;
}

export interface D1DatabaseLike {
  batch(
    statements: D1StatementLike[],
  ): Promise<{ meta: { changes?: number } }[]>;

  prepare(sql: string): D1StatementLike;
}

export function createD1Database(database: D1DatabaseLike): SqlDatabase {
  const prepare = (statement: SqlStatement): D1StatementLike =>
    database.prepare(statement.sql).bind(...statement.values);

  return {
    async batch(statements) {
      const results = await database.batch(statements.map(prepare));

      return results.map((result) => result.meta.changes ?? 0);
    },

    async query(statement) {
      const result = await prepare(statement).all();

      return result.results.filter(isSqlRow);
    },
  };
}
