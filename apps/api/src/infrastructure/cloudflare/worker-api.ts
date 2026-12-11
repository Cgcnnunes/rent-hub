import type { EmailSender } from '../../application/auth/index.ts';
import type { FileStorage } from '../../application/index.ts';
import { checkUsage } from '../../application/usage/index.ts';
import { createApplication } from '../../index.ts';
import type { Application, RequestContext } from '../../index.ts';
import { consoleLogger, systemClock } from '../index.ts';
import { createD1Database, createSqlEmailOutbox } from '../sql/index.ts';
import type { SqlDatabase } from '../sql/index.ts';

import { createCloudflareEmailSender } from './cloudflare-email-sender.ts';
import { createCloudflareUsageSource } from './cloudflare-usage-source.ts';
import type { Fetcher } from './cloudflare-usage-source.ts';
import { EmailDeliveryEnum } from './worker-configuration.ts';
import type {
  WorkerConfiguration,
  WorkerEmail,
} from './worker-configuration.ts';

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

function emailSenderFor(
  email: WorkerEmail,
  database: SqlDatabase,
): EmailSender {
  return email.delivery === EmailDeliveryEnum.CLOUDFLARE
    ? createCloudflareEmailSender(
        email.binding,
        email.senderAddress,
        consoleLogger,
      )
    : createSqlEmailOutbox(database, systemClock);
}

// Calls the global fetch as a function of its own; a detached reference fails on Workers.
const globalFetcher: Fetcher = (url, init) => fetch(url, init);

/** The daily check of the account's free allowances, or null where it is off. */
export function createWorkerUsageCheck(
  configuration: WorkerConfiguration,
  fetcher: Fetcher = globalFetcher,
): (() => Promise<unknown>) | null {
  const { usage } = configuration;

  if (!usage.enabled) return null;

  const dependencies = {
    clock: systemClock,
    emailSender: emailSenderFor(
      configuration.email,
      createD1Database(configuration.database),
    ),
    logger: consoleLogger,
    recipient: usage.recipient,
    source: createCloudflareUsageSource(
      usage.accountId,
      usage.apiToken,
      fetcher,
    ),
  };

  return () => checkUsage(dependencies);
}

/** The whole API on D1, as the deployed Worker runs it, with the email delivery its configuration names. */
export function createWorkerApplication(
  configuration: WorkerConfiguration,
): Application {
  const database = createD1Database(configuration.database);

  return createApplication({
    appOrigin: configuration.appOrigin,
    database,
    emailSender: emailSenderFor(configuration.email, database),
    fileStorage: NO_FILE_STORAGE,
    identifierKey: configuration.identifierKey,
    logger: consoleLogger,
    passwordIterations: configuration.passwordIterations,
  });
}
