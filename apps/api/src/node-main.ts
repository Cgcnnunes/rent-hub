import { consoleLogger } from './infrastructure/index.ts';
import { RECOMMENDED_PBKDF2_ITERATIONS } from './infrastructure/crypto/index.ts';
import {
  assertLocalEnvironment,
  createLocalEmailSender,
  localDataPaths,
  migrateLocalData,
} from './infrastructure/local/index.ts';
import {
  NODE_SERVER_FAILED_EVENT,
  NODE_SERVER_STARTED_EVENT,
  PURGE_FAILED_EVENT,
} from './log-events.ts';
import { ERROR_EVENT, createNodeApplication, createNodeServer } from './node/index.ts';

const FAILURE_EXIT_CODE = 1;

const LOCAL_APP_ORIGIN = 'http://localhost:3000';

const LOCAL_HOST = '127.0.0.1';

const LOCAL_IDENTIFIER_KEY = 'local-development-only-key';

const LOCAL_PORT = 8787;

const PURGE_INTERVAL_MILLISECONDS = 3_600_000;

assertLocalEnvironment(process.env);

const paths = localDataPaths();

migrateLocalData(paths);

const application = createNodeApplication(paths, {
  appOrigin: LOCAL_APP_ORIGIN,
  emailSender: createLocalEmailSender(paths.outbox),
  identifierKey: LOCAL_IDENTIFIER_KEY,
  passwordIterations: RECOMMENDED_PBKDF2_ITERATIONS,
});

const server = createNodeServer(application.handler);

function purgeExpired(): void {
  application.purgeExpired().catch(() => {
    consoleLogger.error(PURGE_FAILED_EVENT);
  });
}

server.on(ERROR_EVENT, () => {
  consoleLogger.error(NODE_SERVER_FAILED_EVENT);

  process.exitCode = FAILURE_EXIT_CODE;
});

server.listen(LOCAL_PORT, LOCAL_HOST, () => {
  consoleLogger.info(NODE_SERVER_STARTED_EVENT);

  purgeExpired();

  setInterval(purgeExpired, PURGE_INTERVAL_MILLISECONDS).unref();
});
