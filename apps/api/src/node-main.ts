import { DatabaseSync } from 'node:sqlite';

import { createApplication } from './create-api.ts';
import { consoleLogger } from './infrastructure/console-logger.ts';
import { RECOMMENDED_PBKDF2_ITERATIONS } from './infrastructure/crypto/pbkdf2-password-hasher.ts';
import {
  localDataPaths,
  migrateLocalData,
} from './infrastructure/local/local-data.ts';
import { createLocalEmailSender } from './infrastructure/local/local-email-sender.ts';
import { assertLocalEnvironment } from './infrastructure/local/local-environment.ts';
import { createLocalFileStorage } from './infrastructure/local/local-file-storage.ts';
import { createLocalMalwareScanner } from './infrastructure/local/local-malware-scanner.ts';
import { createSqliteDatabase } from './infrastructure/sql/sqlite-database.ts';
import {
  NODE_SERVER_FAILED_EVENT,
  NODE_SERVER_STARTED_EVENT,
  PURGE_FAILED_EVENT,
} from './log-events.ts';
import { createNodeServer } from './node-server.ts';

const FAILURE_EXIT_CODE = 1;

const LOCAL_APP_ORIGIN = 'http://localhost:3000';

const LOCAL_HOST = '127.0.0.1';

const LOCAL_IDENTIFIER_KEY = 'local-development-only-key';

const LOCAL_PORT = 8787;

const PURGE_INTERVAL_MILLISECONDS = 3_600_000;

const SERVER_ERROR_EVENT = 'error';

assertLocalEnvironment(process.env);

const paths = localDataPaths();

migrateLocalData(paths);

const application = createApplication({
  appOrigin: LOCAL_APP_ORIGIN,
  database: createSqliteDatabase(new DatabaseSync(paths.database)),
  emailSender: createLocalEmailSender(paths.outbox),
  fileStorage: createLocalFileStorage(paths.storage),
  identifierKey: LOCAL_IDENTIFIER_KEY,
  logger: consoleLogger,
  malwareScanner: createLocalMalwareScanner(),
  passwordIterations: RECOMMENDED_PBKDF2_ITERATIONS,
});

const server = createNodeServer(application.handler);

function purgeExpired(): void {
  application.purgeExpired().catch(() => {
    consoleLogger.error(PURGE_FAILED_EVENT);
  });
}

server.on(SERVER_ERROR_EVENT, () => {
  consoleLogger.error(NODE_SERVER_FAILED_EVENT);

  process.exitCode = FAILURE_EXIT_CODE;
});

server.listen(LOCAL_PORT, LOCAL_HOST, () => {
  consoleLogger.info(NODE_SERVER_STARTED_EVENT);

  purgeExpired();

  setInterval(purgeExpired, PURGE_INTERVAL_MILLISECONDS).unref();
});
