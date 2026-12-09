import type { EmailSender } from '../../application/auth/index.ts';
import type { FileStorage } from '../../application/index.ts';
import { createApplication } from '../../index.ts';
import type {
  Application,
  RequestContext,
  RequestHandler,
} from '../../index.ts';
import { consoleLogger } from '../index.ts';
import { createD1Database } from '../sql/index.ts';
import type { D1DatabaseLike } from '../sql/index.ts';

const CLIENT_ADDRESS_HEADER = 'cf-connecting-ip';

export interface WorkerApiOptions {
  appOrigin: string;
  database: D1DatabaseLike;
  emailSender: EmailSender;
  fileStorage: FileStorage;
  identifierKey: string;
  passwordIterations: number;
}

export function workerRequestContext(request: Request): RequestContext {
  return { clientAddress: request.headers.get(CLIENT_ADDRESS_HEADER) };
}

export function createWorkerApplication(
  options: WorkerApiOptions,
): Application {
  return createApplication({
    appOrigin: options.appOrigin,
    database: createD1Database(options.database),
    emailSender: options.emailSender,
    fileStorage: options.fileStorage,
    identifierKey: options.identifierKey,
    logger: consoleLogger,
    passwordIterations: options.passwordIterations,
  });
}

export function createWorkerApi(options: WorkerApiOptions): RequestHandler {
  return createWorkerApplication(options).handler;
}
