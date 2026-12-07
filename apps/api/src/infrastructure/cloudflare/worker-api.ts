import type { EmailSender } from '../../application/auth/ports.ts';
import { createApi } from '../../create-api.ts';
import type { RequestHandler } from '../../handler.ts';
import type { RequestContext } from '../../http.ts';
import { consoleLogger } from '../console-logger.ts';
import { createD1Database } from '../sql/d1-database.ts';
import type { D1DatabaseLike } from '../sql/d1-database.ts';

const CLIENT_ADDRESS_HEADER = 'cf-connecting-ip';

export interface WorkerApiOptions {
  appOrigin: string;
  database: D1DatabaseLike;
  emailSender: EmailSender;
  identifierKey: string;
  passwordIterations: number;
}

export function workerRequestContext(request: Request): RequestContext {
  return { clientAddress: request.headers.get(CLIENT_ADDRESS_HEADER) };
}

export function createWorkerApi(options: WorkerApiOptions): RequestHandler {
  return createApi({
    appOrigin: options.appOrigin,
    database: createD1Database(options.database),
    emailSender: options.emailSender,
    identifierKey: options.identifierKey,
    logger: consoleLogger,
    passwordIterations: options.passwordIterations,
  });
}
