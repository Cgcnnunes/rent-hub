import { Miniflare } from 'miniflare';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { loadMigrations } from './migrations.ts';
import { loadSeed } from './seed.ts';

function statements(sql: string): string[] {
  return sql
    .split(';')
    .map((statement) => statement.trim())
    .filter(Boolean);
}

describe('account schema in local D1', () => {
  let worker: Miniflare;

  beforeAll(async () => {
    worker = new Miniflare({
      compatibilityDate: '2026-07-30',
      d1Databases: ['DB'],
      modules: true,
      script: 'export default { fetch() { return new Response("ok") } }',
    });

    await worker.ready;
  }, 30_000);

  afterAll(async () => {
    await worker?.dispose();
  });

  it('enforces owner membership and account-scoped access in D1', async () => {
    const database = await worker.getD1Database('DB');
    await database.batch(
      statements(loadMigrations()[0].sql).map((statement) =>
        database.prepare(statement),
      ),
    );
    await database.batch([
      database.prepare("INSERT INTO users (id) VALUES ('owner'), ('member')"),
      database.prepare(
        "INSERT INTO accounts (id, owner_user_id) VALUES ('first', 'owner')",
      ),
      database.prepare(
        "INSERT INTO account_memberships (account_id, user_id) VALUES ('first', 'owner')",
      ),
      database.prepare(
        "INSERT INTO accounts (id, owner_user_id) VALUES ('second', 'owner')",
      ),
      database.prepare(
        "INSERT INTO account_memberships (account_id, user_id) VALUES ('second', 'owner'), ('first', 'member')",
      ),
    ]);

    await expect(
      database
        .prepare(
          "INSERT INTO membership_area_access VALUES ('second', 'member', 'payments', 'viewer')",
        )
        .run(),
    ).rejects.toThrow();
    await expect(
      database
        .prepare(
          "INSERT INTO accounts (id, owner_user_id) VALUES ('third', 'owner')",
        )
        .run(),
    ).rejects.toThrow();
    await expect(
      database
        .prepare(
          "INSERT INTO membership_area_access VALUES ('first', 'member', 'payments', 'admin')",
        )
        .run(),
    ).rejects.toThrow();
  }, 30_000);

  it('applies the synthetic seed repeatedly in D1', async () => {
    const database = await worker.getD1Database('DB');
    const seed = statements(loadSeed());

    for (let run = 0; run < 2; run += 1) {
      await database.batch(
        seed.map((statement) => database.prepare(statement)),
      );
    }

    const result = await database
      .prepare(
        "SELECT count(*) AS total FROM account_memberships WHERE user_id LIKE 'synthetic-%'",
      )
      .all();

    expect(result.results).toEqual([{ total: 5 }]);
  }, 30_000);
});
