import { DatabaseSync } from 'node:sqlite';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { sqlStatements } from '../../testing/index.ts';

import { applyMigrations, loadMigrations } from './migrations.ts';
import { loadSeed } from './seed.ts';

const NEWER_TABLES = ['deposit_movements', 'rent_changes'];

describe('local account migrations', () => {
  let database: DatabaseSync;

  beforeEach(() => {
    database = new DatabaseSync(':memory:', {
      enableForeignKeyConstraints: false,
    });
  });

  afterEach(() => {
    database.close();
  });

  it('applies migrations atomically and can be run again without losing data', () => {
    const migrations = loadMigrations();
    applyMigrations(database, migrations);
    database.exec("INSERT INTO users (id) VALUES ('owner')");
    database.exec(`
      BEGIN;
      INSERT INTO accounts (id, owner_user_id) VALUES ('account', 'owner');
      INSERT INTO account_memberships (account_id, user_id) VALUES ('account', 'owner');
      COMMIT;
    `);

    applyMigrations(database, migrations);

    expect(database.prepare('SELECT id FROM accounts').all()).toEqual([
      { id: 'account' },
    ]);
    expect(
      database.prepare('SELECT name FROM schema_migrations').all(),
    ).toHaveLength(migrations.length);
  });

  it('rejects altered, removed, or out-of-order applied migrations', () => {
    const migrations = loadMigrations();
    applyMigrations(database, migrations);

    expect(() =>
      applyMigrations(database, [{ ...migrations[0], checksum: 'changed' }]),
    ).toThrow('Applied migration is missing, reordered, or changed');
    expect(() => applyMigrations(database, [])).toThrow(
      'Applied migration is missing, reordered, or changed',
    );
    expect(() =>
      applyMigrations(database, [
        { checksum: 'new', name: '0000_earlier.sql', sql: 'SELECT 1;' },
        ...migrations,
      ]),
    ).toThrow('Applied migration is missing, reordered, or changed');
  });

  it('rolls back both schema and migration ledger when a migration fails', () => {
    expect(() =>
      applyMigrations(database, [
        ...loadMigrations(),
        { checksum: 'invalid', name: '0002_invalid.sql', sql: 'INVALID SQL;' },
      ]),
    ).toThrow();

    const tables = database
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
      .all();

    expect(tables).toEqual([]);
  });

  it('enforces owner membership, account isolation and valid access levels', () => {
    applyMigrations(database, loadMigrations());
    database.exec("INSERT INTO users (id) VALUES ('owner'), ('member')");
    database.exec(`
      BEGIN;
      INSERT INTO accounts (id, owner_user_id) VALUES ('first', 'owner');
      INSERT INTO account_memberships (account_id, user_id) VALUES ('first', 'owner');
      INSERT INTO accounts (id, owner_user_id) VALUES ('second', 'owner');
      INSERT INTO account_memberships (account_id, user_id) VALUES ('second', 'owner');
      INSERT INTO account_memberships (account_id, user_id) VALUES ('first', 'member');
      COMMIT;
    `);

    expect(() =>
      database.exec(
        "INSERT INTO membership_area_access VALUES ('second', 'member', 'payments', 'viewer')",
      ),
    ).toThrow();
    expect(() =>
      database.exec(
        "INSERT INTO membership_area_access VALUES ('first', 'member', 'payments', 'admin')",
      ),
    ).toThrow();

    database.exec(
      "INSERT INTO membership_area_access VALUES ('first', 'member', 'payments', 'viewer')",
    );

    expect(() =>
      database.exec(
        "DELETE FROM account_memberships WHERE account_id = 'first' AND user_id = 'member'",
      ),
    ).toThrow();
    expect(() =>
      database.exec(
        "DELETE FROM account_memberships WHERE account_id = 'first' AND user_id = 'owner'",
      ),
    ).toThrow();
    expect(() =>
      database.exec(
        "INSERT INTO accounts (id, owner_user_id) VALUES ('missing-owner-membership', 'owner')",
      ),
    ).toThrow();
    expect(() =>
      database.exec(
        "INSERT INTO account_memberships (account_id, user_id) VALUES ('first', 'owner')",
      ),
    ).toThrow();
  });

  it('keeps the rent history when its table is rebuilt for deposit movements', () => {
    const migrations = loadMigrations();

    const rebuild = migrations.findIndex((migration) =>
      migration.name.startsWith('0010_'),
    );

    applyMigrations(database, migrations.slice(0, rebuild));

    // The seed gives the history a real contract; its rows for the newer tables wait for them.
    database.exec('BEGIN');

    for (const statement of sqlStatements(loadSeed())) {
      if (!NEWER_TABLES.some((table) => statement.includes(table))) {
        database.exec(statement);
      }
    }

    database.exec('COMMIT');

    database.exec(`
      INSERT INTO rent_history
        (id, account_id, contract_id, subject_type, subject_id, action, amount_after, occurred_at)
      VALUES ('kept', 'synthetic-account-first', 'synthetic-contract-signed', 'rent_receipt', 'receipt', 'added', 500,
        '2026-01-01T00:00:00.000Z')
    `);
    applyMigrations(database, migrations);
    database.exec(`
      INSERT INTO rent_history
        (id, account_id, contract_id, subject_type, subject_id, action, occurred_at)
      VALUES ('new', 'synthetic-account-first', 'synthetic-contract-signed', 'deposit_movement', 'movement', 'added',
        '2026-01-02T00:00:00.000Z')
    `);

    expect(
      database
        .prepare(
          'SELECT id, subject_type, amount_after FROM rent_history ORDER BY occurred_at',
        )
        .all(),
    ).toEqual([
      { amount_after: 500, id: 'kept', subject_type: 'rent_receipt' },
      { amount_after: null, id: 'new', subject_type: 'deposit_movement' },
    ]);
    expect(
      database
        .prepare(
          "SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'rent_history' AND name LIKE 'rent_history_%' ORDER BY name",
        )
        .all(),
    ).toEqual([
      { name: 'rent_history_contract_idx' },
      { name: 'rent_history_related_idx' },
      { name: 'rent_history_subject_idx' },
    ]);
  });
});
