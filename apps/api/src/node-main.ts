import { consoleLogger } from './infrastructure/console-logger.ts';
import { assertLocalEnvironment } from './infrastructure/local/local-environment.ts';
import {
  NODE_SERVER_FAILED_EVENT,
  NODE_SERVER_STARTED_EVENT,
} from './log-events.ts';
import { createNodeServer } from './node-server.ts';

const FAILURE_EXIT_CODE = 1;

const LOCAL_HOST = '127.0.0.1';

const LOCAL_PORT = 8787;

const SERVER_ERROR_EVENT = 'error';

assertLocalEnvironment(process.env);

const server = createNodeServer();

server.on(SERVER_ERROR_EVENT, () => {
  consoleLogger.error(NODE_SERVER_FAILED_EVENT);

  process.exitCode = FAILURE_EXIT_CODE;
});

server.listen(LOCAL_PORT, LOCAL_HOST, () => {
  consoleLogger.info(NODE_SERVER_STARTED_EVENT);
});
