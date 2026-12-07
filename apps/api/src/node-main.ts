import { DatabaseSync } from 'node:sqlite';

import { createApi } from './create-api.ts';
import { consoleLogger } from './infrastructure/console-logger.ts';
import { RECOMMENDED_PBKDF2_ITERATIONS } from './infrastructure/crypto/pbkdf2-password-hasher.ts';
import {
  localDataPaths,
  migrateLocalData,
} from './infrastructure/local/local-data.ts';
import { createLocalEmailSender } from './infrastructure/local/local-email-sender.ts';
import { assertLocalEnvironment } from './infrastructure/local/local-environment.ts';
import { createSqliteDatabase } from './infrastructure/sql/sqlite-database.ts';
import {
  NODE_SERVER_FAILED_EVENT,
  NODE_SERVER_STARTED_EVENT,
} from './log-events.ts';
import { createNodeServer } from './node-server.ts';

const FAILURE_EXIT_CODE = 1;

const LOCAL_APP_ORIGIN = 'http://localhost:3000';

const LOCAL_HOST = '127.0.0.1';

const LOCAL_IDENTIFIER_KEY = 'local-development-only-key';

const LOCAL_PORT = 8787;

const SERVER_ERROR_EVENT = 'error';

assertLocalEnvironment(process.env);

const paths = localDataPaths();

migrateLocalData(paths);

const server = createNodeServer(
  createApi({
    appOrigin: LOCAL_APP_ORIGIN,
    database: createSqliteDatabase(new DatabaseSync(paths.database)),
    emailSender: createLocalEmailSender(paths.outbox),
    identifierKey: LOCAL_IDENTIFIER_KEY,
    logger: consoleLogger,
    passwordIterations: RECOMMENDED_PBKDF2_ITERATIONS,
  }),
);

server.on(SERVER_ERROR_EVENT, () => {
  consoleLogger.error(NODE_SERVER_FAILED_EVENT);

  process.exitCode = FAILURE_EXIT_CODE;
});

server.listen(LOCAL_PORT, LOCAL_HOST, () => {
  consoleLogger.info(NODE_SERVER_STARTED_EVENT);
});
