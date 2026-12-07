import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  localDataPaths,
  migrateLocalData,
  queryLocalData,
  resetLocalData,
  setUpLocalData,
} from './local-data.ts';
import type { LocalDataPaths } from './local-data.ts';

describe('local data commands', () => {
  let root: string;
  let paths: LocalDataPaths;

  beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), 'rent-hub-local-'));
    paths = localDataPaths(path.join(root, 'data'));
  });

  afterEach(() => {
    rmSync(root, { force: true, recursive: true });
  });

  it('keeps the default data inside the ignored API directory', () => {
    const defaults = localDataPaths();

    expect(defaults.directory.replaceAll('\\', '/')).toMatch(
      /\/apps\/api\/\.local\/?$/,
    );
    expect(path.dirname(defaults.database)).toBe(
      path.dirname(defaults.storage),
    );
  });

  it('migrates without adding synthetic data', () => {
    migrateLocalData(paths);

    expect(queryLocalData(paths, 'SELECT id FROM users')).toEqual([]);
    expect(existsSync(paths.storage)).toBe(false);
  });

  it('sets up the database, synthetic data and private storage repeatedly', () => {
    setUpLocalData(paths);
    setUpLocalData(paths);

    expect(
      queryLocalData(paths, 'SELECT count(*) AS total FROM users'),
    ).toEqual([{ total: 4 }]);
    expect(existsSync(paths.storage)).toBe(true);
  });

  it('opens the database read-only for queries', () => {
    setUpLocalData(paths);

    expect(() => queryLocalData(paths, 'DELETE FROM users')).toThrow();
    expect(
      queryLocalData(paths, 'SELECT count(*) AS total FROM users'),
    ).toEqual([{ total: 4 }]);
  });

  it('does not create a database when a query runs before setup', () => {
    expect(() => queryLocalData(paths, 'SELECT 1')).toThrow(
      'Local database not found',
    );
    expect(existsSync(paths.directory)).toBe(false);
  });

  it('resets local changes and stored files to the synthetic baseline', () => {
    setUpLocalData(paths);

    const database = new DatabaseSync(paths.database);

    try {
      database.exec("INSERT INTO users (id) VALUES ('manual-user')");
    } finally {
      database.close();
    }

    writeFileSync(path.join(paths.storage, 'object'), 'synthetic');
    writeFileSync(path.join(paths.directory, 'unrelated'), 'kept');

    resetLocalData(paths);

    expect(
      queryLocalData(
        paths,
        "SELECT count(*) AS total FROM users WHERE id = 'manual-user'",
      ),
    ).toEqual([{ total: 0 }]);
    expect(existsSync(path.join(paths.storage, 'object'))).toBe(false);
    expect(existsSync(paths.storage)).toBe(true);
    expect(existsSync(path.join(paths.directory, 'unrelated'))).toBe(true);
  });
});
