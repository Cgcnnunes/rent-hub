import { DatabaseSync } from 'node:sqlite';

import { createApplication } from '../index.ts';
import type { ApiOptions, Application } from '../index.ts';
import { consoleLogger } from '../infrastructure/index.ts';
import {
  createLocalFileStorage,
  createLocalMalwareScanner,
} from '../infrastructure/local/index.ts';
import type { LocalDataPaths } from '../infrastructure/local/index.ts';
import { createSqliteDatabase } from '../infrastructure/sqlite/index.ts';

export type NodeApplicationOptions = Pick<
  ApiOptions,
  'appOrigin' | 'emailSender' | 'identifierKey' | 'passwordIterations'
>;

/** The whole API on a migrated local SQLite database and local files, as the Node server runs it. */
export function createNodeApplication(
  paths: LocalDataPaths,
  options: NodeApplicationOptions,
): Application {
  return createApplication({
    ...options,
    database: createSqliteDatabase(new DatabaseSync(paths.database)),
    fileStorage: createLocalFileStorage(paths.storage),
    logger: consoleLogger,
    malwareScanner: createLocalMalwareScanner(),
  });
}
