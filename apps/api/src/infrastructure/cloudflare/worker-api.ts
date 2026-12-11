import type { FileStorage } from '../../application/index.ts';
import { createApplication } from '../../index.ts';
import type { Application, RequestContext } from '../../index.ts';
import { consoleLogger, systemClock } from '../index.ts';
import { createD1Database, createSqlEmailOutbox } from '../sql/index.ts';

import type { WorkerConfiguration } from './worker-configuration.ts';

const CLIENT_ADDRESS_HEADER = 'cf-connecting-ip';

const NO_FILE_STORAGE_MESSAGE = 'No file storage is configured';

// No bucket is bound yet (#12) and no malware scanner is configured (#23), so the API accepts no
// file and none can exist. Uploads answer UPLOADS_UNAVAILABLE before they reach the storage.
const NO_FILE_STORAGE: FileStorage = {
  delete: () => Promise.resolve(),
  get: () => Promise.resolve(null),
  put: () => Promise.reject(new Error(NO_FILE_STORAGE_MESSAGE)),
};

export function workerRequestContext(request: Request): RequestContext {
  return { clientAddress: request.headers.get(CLIENT_ADDRESS_HEADER) };
}

/** The whole API on D1, as the deployed Worker runs it. Emails are recorded in the outbox, the only delivery that exists. */
export function createWorkerApplication(
  configuration: WorkerConfiguration,
): Application {
  const database = createD1Database(configuration.database);

  return createApplication({
    appOrigin: configuration.appOrigin,
    database,
    emailSender: createSqlEmailOutbox(database, systemClock),
    fileStorage: NO_FILE_STORAGE,
    identifierKey: configuration.identifierKey,
    logger: consoleLogger,
    passwordIterations: configuration.passwordIterations,
  });
}
