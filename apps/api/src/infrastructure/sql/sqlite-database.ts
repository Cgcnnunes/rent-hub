import type { DatabaseSync } from 'node:sqlite';

import { runInTransaction } from '../sqlite/transaction.ts';

import type { SqlDatabase } from './sql-database.ts';

export function createSqliteDatabase(database: DatabaseSync): SqlDatabase {
  return {
    batch(statements) {
      try {
        const changes: number[] = [];

        runInTransaction(database, () => {
          for (const statement of statements) {
            const result = database
              .prepare(statement.sql)
              .run(...statement.values);

            changes.push(Number(result.changes));
          }
        });

        return Promise.resolve(changes);
      } catch (error) {
        return Promise.reject(error);
      }
    },

    query(statement) {
      try {
        return Promise.resolve(
          database.prepare(statement.sql).all(...statement.values),
        );
      } catch (error) {
        return Promise.reject(error);
      }
    },
  };
}
