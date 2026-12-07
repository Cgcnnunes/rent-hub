import { lstatSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

import { PRIVATE_DIRECTORY_MODE } from './file-modes.ts';
import { applyMigrations, loadMigrations } from '../sqlite/migrations.ts';
import { applySeed, loadSeed } from '../sqlite/seed.ts';

const DATABASE_FILE_NAME = 'rent-hub.sqlite';

const DATABASE_SIDECAR_SUFFIXES = ['', '-journal', '-shm', '-wal'];

const DEFAULT_DIRECTORY = new URL('../../../.local/', import.meta.url);

const OUTBOX_DIRECTORY_NAME = 'outbox';

const STORAGE_DIRECTORY_NAME = 'storage';

export interface LocalDataPaths {
  database: string;
  directory: string;
  outbox: string;
  storage: string;
}

export type LocalRow = ReturnType<
  ReturnType<DatabaseSync['prepare']>['all']
>[number];

export function localDataPaths(
  directory: string = fileURLToPath(DEFAULT_DIRECTORY),
): LocalDataPaths {
  return {
    database: path.join(directory, DATABASE_FILE_NAME),
    directory,
    outbox: path.join(directory, OUTBOX_DIRECTORY_NAME),
    storage: path.join(directory, STORAGE_DIRECTORY_NAME),
  };
}

function rejectSymbolicLink(target: string): void {
  if (lstatSync(target, { throwIfNoEntry: false })?.isSymbolicLink()) {
    throw new Error(`Local data path must not be a symbolic link: ${target}`);
  }
}

function withDatabase<Result>(
  paths: LocalDataPaths,
  readOnly: boolean,
  run: (database: DatabaseSync) => Result,
): Result {
  rejectSymbolicLink(paths.directory);

  if (!readOnly) mkdirSync(paths.directory, { recursive: true });

  rejectSymbolicLink(paths.database);

  if (readOnly && !lstatSync(paths.database, { throwIfNoEntry: false })) {
    throw new Error('Local database not found; run the local setup first');
  }

  const database = new DatabaseSync(paths.database, { readOnly });

  try {
    return run(database);
  } finally {
    database.close();
  }
}

export function migrateLocalData(paths: LocalDataPaths): void {
  withDatabase(paths, false, (database) => {
    applyMigrations(database, loadMigrations());
  });
}

export function seedLocalData(paths: LocalDataPaths): void {
  withDatabase(paths, false, (database) => {
    applyMigrations(database, loadMigrations());

    applySeed(database, loadSeed());
  });
}

export function setUpLocalData(paths: LocalDataPaths): void {
  seedLocalData(paths);

  rejectSymbolicLink(paths.storage);

  mkdirSync(paths.storage, { mode: PRIVATE_DIRECTORY_MODE, recursive: true });
}

export function resetLocalData(paths: LocalDataPaths): void {
  rejectSymbolicLink(paths.directory);

  rejectSymbolicLink(paths.storage);

  rejectSymbolicLink(paths.outbox);

  rmSync(paths.outbox, { force: true, recursive: true });

  for (const suffix of DATABASE_SIDECAR_SUFFIXES) {
    rmSync(`${paths.database}${suffix}`, { force: true });
  }

  rmSync(paths.storage, { force: true, recursive: true });

  setUpLocalData(paths);
}

export function queryLocalData(paths: LocalDataPaths, sql: string): LocalRow[] {
  return withDatabase(paths, true, (database) => database.prepare(sql).all());
}
