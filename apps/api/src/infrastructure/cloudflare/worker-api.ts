import type { Clock, EmailSender } from '../../application/auth/index.ts';
import type { FileStorage, MalwareScanner } from '../../application/index.ts';
import { checkUsage, remindOfTrialEnd } from '../../application/usage/index.ts';
import { createApplication } from '../../index.ts';
import type { Application, RequestContext } from '../../index.ts';
import { consoleLogger, systemClock } from '../index.ts';
import { createD1Database, createSqlEmailOutbox } from '../sql/index.ts';
import type { SqlDatabase } from '../sql/index.ts';

import { createCloudRunMalwareScanner } from './cloud-run-malware-scanner.ts';
import { createCloudflareEmailSender } from './cloudflare-email-sender.ts';
import { createCloudflareUsageSource } from './cloudflare-usage-source.ts';
import type { Fetcher } from './cloudflare-analytics.ts';
import { createGoogleIdentity } from './google-identity.ts';
import { createR2FileStorage } from './r2-file-storage.ts';
import { EmailDeliveryEnum } from './worker-configuration.ts';
import type { WorkerConfiguration, WorkerEmail, WorkerScanner } from './worker-configuration.ts';

const CLIENT_ADDRESS_HEADER = 'cf-connecting-ip';

const NO_FILE_STORAGE_MESSAGE = 'No file storage is configured';

// Used where no bucket is bound, so no file can exist. A scanner is refused without a bucket, so
// uploads answer UPLOADS_UNAVAILABLE before they reach any storage.
const NO_FILE_STORAGE: FileStorage = {
  delete: () => Promise.resolve(),
  open: () => Promise.resolve(null),
  put: () => Promise.reject(new Error(NO_FILE_STORAGE_MESSAGE)),
};

export function workerRequestContext(request: Request): RequestContext {
  return { clientAddress: request.headers.get(CLIENT_ADDRESS_HEADER) };
}

function emailSenderFor(email: WorkerEmail, database: SqlDatabase): EmailSender {
  return email.delivery === EmailDeliveryEnum.CLOUDFLARE
    ? createCloudflareEmailSender(email.binding, email.senderAddress, consoleLogger)
    : createSqlEmailOutbox(database, systemClock);
}

// Calls the global fetch as a function of its own; a detached reference fails on Workers.
const globalFetcher: Fetcher = (url, init) => fetch(url, init);

function malwareScannerFor(scanner: WorkerScanner): MalwareScanner | undefined {
  if (!scanner.enabled) return undefined;

  const { account, origin } = scanner;

  return createCloudRunMalwareScanner(
    origin,
    createGoogleIdentity(account, origin, globalFetcher, systemClock),
    globalFetcher,
    consoleLogger,
  );
}

/**
 * The daily check of the account's free allowances and of the end of Google's trial, or null where
 * it is off. The two emails do not depend on each other: a failure of one still lets the other go.
 */
export function createWorkerUsageCheck(
  configuration: WorkerConfiguration,
  fetcher: Fetcher = globalFetcher,
  clock: Clock = systemClock,
): (() => Promise<unknown>) | null {
  const { files, usage } = configuration;

  if (!usage.enabled) return null;

  const dependencies = {
    clock,
    emailSender: emailSenderFor(configuration.email, createD1Database(configuration.database)),
    logger: consoleLogger,
    recipient: usage.recipient,
    source: createCloudflareUsageSource(
      { accountId: usage.accountId, apiToken: usage.apiToken, files: files.enabled },
      fetcher,
    ),
  };

  return () => remindOfTrialEnd(dependencies).finally(() => checkUsage(dependencies));
}

/** The whole API on D1, as the deployed Worker runs it, with the email delivery its configuration names. */
export function createWorkerApplication(configuration: WorkerConfiguration): Application {
  const database = createD1Database(configuration.database);

  const { files } = configuration;

  return createApplication({
    appOrigin: configuration.appOrigin,
    database,
    emailSender: emailSenderFor(configuration.email, database),
    fileStorage: files.enabled ? createR2FileStorage(files.bucket) : NO_FILE_STORAGE,
    identifierKey: configuration.identifierKey,
    logger: consoleLogger,
    malwareScanner: malwareScannerFor(configuration.scanner),
    maximumStoredBytes: files.enabled ? files.limitBytes : undefined,
    passwordIterations: configuration.passwordIterations,
  });
}
