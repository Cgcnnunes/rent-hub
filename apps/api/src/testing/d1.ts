import { Miniflare } from 'miniflare';
import { afterAll, beforeAll } from 'vitest';

import { createD1Database } from '../infrastructure/sql/index.ts';
import type {
  D1DatabaseLike,
  SqlDatabase,
} from '../infrastructure/sql/index.ts';

import { LOCAL_D1_TIMEOUT } from './fixtures.ts';
import { loadMigrations } from '../infrastructure/sqlite/index.ts';

const STATEMENT_SEPARATOR = ';';

const D1_BINDING = 'DB';

export interface LocalD1 {
  database: SqlDatabase;
  dispose(): Promise<void>;
}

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

// A local D1 database in Miniflare with every migration applied.
export async function startLocalD1(): Promise<LocalD1> {
  const worker = new Miniflare({
    compatibilityDate: '2026-07-30',
    d1Databases: [D1_BINDING],
    modules: true,
    script: 'export default { fetch() { return new Response("ok") } }',
  });

  const d1 = await worker.getD1Database(D1_BINDING);

  await applyMigrationsToD1(d1);

  return { database: createD1Database(d1), dispose: () => worker.dispose() };
}

// Starts a local D1 for the tests of the enclosing block and stops it afterwards; the result reads the database.
export function useLocalD1(): () => SqlDatabase {
  let local: LocalD1 | undefined;

  beforeAll(async () => {
    local = await startLocalD1();
  }, LOCAL_D1_TIMEOUT);

  afterAll(async () => {
    await local?.dispose();
  });

  return () => {
    if (!local) throw new Error('The local D1 has not started');

    return local.database;
  };
}
