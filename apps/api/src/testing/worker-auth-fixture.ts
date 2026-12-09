import type { Application } from '../index.ts';
import {
  createWorkerApplication,
  workerRequestContext,
} from '../infrastructure/cloudflare/index.ts';
import type { D1DatabaseLike } from '../infrastructure/sql/index.ts';

const INSERT_OUTBOX_SQL =
  'INSERT INTO test_outbox (recipient, subject, body) VALUES (?, ?, ?)';

interface FixtureEnvironment {
  APP_ORIGIN: string;
  DB: D1DatabaseLike;
  IDENTIFIER_KEY: string;
  PASSWORD_ITERATIONS: string;
}

function application(environment: FixtureEnvironment): Application {
  return createWorkerApplication({
    appOrigin: environment.APP_ORIGIN,
    database: environment.DB,
    emailSender: {
      async send(message) {
        await environment.DB.batch([
          environment.DB.prepare(INSERT_OUTBOX_SQL).bind(
            message.to,
            message.subject,
            message.text,
          ),
        ]);
      },
    },
    fileStorage: {
      delete: () => Promise.resolve(),
      get: () => Promise.resolve(null),
      put: () => Promise.resolve(),
    },
    identifierKey: environment.IDENTIFIER_KEY,
    passwordIterations: Number(environment.PASSWORD_ITERATIONS),
  });
}

export default {
  fetch(request: Request, environment: FixtureEnvironment): Promise<Response> {
    return application(environment).handler(
      request,
      workerRequestContext(request),
    );
  },

  async scheduled(
    _controller: unknown,
    environment: FixtureEnvironment,
  ): Promise<void> {
    await application(environment).purgeExpired();
  },
};
