import { DatabaseSync } from 'node:sqlite';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { applyMigrations, loadMigrations } from './migrations.ts';
import { applySeed, loadSeed } from './seed.ts';

function snapshot(database: DatabaseSync): unknown {
  return [
    'SELECT * FROM users ORDER BY id',
    'SELECT * FROM accounts ORDER BY id',
    'SELECT * FROM account_memberships ORDER BY account_id, user_id',
    'SELECT * FROM membership_area_access ORDER BY account_id, user_id, area',
    'SELECT * FROM invitations ORDER BY id',
    'SELECT * FROM invitation_area_access ORDER BY invitation_id, area',
    'SELECT * FROM properties ORDER BY id',
    'SELECT * FROM rentable_rooms ORDER BY id',
    'SELECT * FROM tenants ORDER BY id',
    'SELECT * FROM property_tenants ORDER BY property_id, tenant_id',
    'SELECT * FROM contracts ORDER BY id',
    'SELECT * FROM contract_tenants ORDER BY contract_id, tenant_id',
    'SELECT * FROM rent_ledgers ORDER BY contract_id',
    'SELECT * FROM expected_rents ORDER BY id',
    'SELECT * FROM rent_receipts ORDER BY id',
    'SELECT * FROM rent_allocations ORDER BY receipt_id, expected_rent_id',
    'SELECT * FROM rent_schedules ORDER BY contract_id',
    'SELECT * FROM deposit_movements ORDER BY id',
    'SELECT * FROM rent_changes ORDER BY id',
  ].map((sql) => database.prepare(sql).all());
}

describe('local synthetic seed', () => {
  let database: DatabaseSync;

  beforeEach(() => {
    database = new DatabaseSync(':memory:');
    applyMigrations(database, loadMigrations());
  });

  afterEach(() => {
    database.close();
  });

  it('creates the same synthetic records in separate databases', () => {
    const other = new DatabaseSync(':memory:');

    try {
      applyMigrations(other, loadMigrations());
      applySeed(database, loadSeed());
      applySeed(other, loadSeed());

      expect(snapshot(database)).toEqual(snapshot(other));
    } finally {
      other.close();
    }

    expect(
      database
        .prepare('SELECT id, owner_user_id FROM accounts ORDER BY id')
        .all(),
    ).toEqual([
      { id: 'synthetic-account-first', owner_user_id: 'synthetic-user-owner' },
      {
        id: 'synthetic-account-second',
        owner_user_id: 'synthetic-user-second-owner',
      },
    ]);
    expect(
      database
        .prepare(
          "SELECT account_id FROM account_memberships WHERE user_id = 'synthetic-user-editor' ORDER BY account_id",
        )
        .all(),
    ).toEqual([
      { account_id: 'synthetic-account-first' },
      { account_id: 'synthetic-account-second' },
    ]);
  });

  it('uses only synthetic identifiers', () => {
    applySeed(database, loadSeed());

    for (const [table, column] of [
      ['users', 'id'],
      ['accounts', 'id'],
      ['account_memberships', 'user_id'],
      ['membership_area_access', 'user_id'],
    ]) {
      expect(
        database
          .prepare(
            `SELECT count(*) AS total FROM ${table} WHERE ${column} NOT LIKE 'synthetic-%'`,
          )
          .get(),
      ).toEqual({ total: 0 });
    }
  });

  it('can be applied again without changing or duplicating records', () => {
    applySeed(database, loadSeed());
    database.exec(
      "UPDATE membership_area_access SET access_level = 'editor' WHERE user_id = 'synthetic-user-viewer' AND area = 'payments'",
    );

    const before = snapshot(database);

    applySeed(database, loadSeed());

    expect(snapshot(database)).toEqual(before);
  });

  it('rolls back every record when the seed fails', () => {
    expect(() =>
      applySeed(database, `${loadSeed()}\nINSERT INTO missing VALUES (1);`),
    ).toThrow();
    expect(database.prepare('SELECT id FROM users').all()).toEqual([]);
  });
});
