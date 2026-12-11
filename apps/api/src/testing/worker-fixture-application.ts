import type { Application } from '../index.ts';
import { createWorkerApplication } from '../infrastructure/cloudflare/index.ts';
import type { D1DatabaseLike } from '../infrastructure/sql/index.ts';

const INSERT_OUTBOX_SQL =
  'INSERT INTO test_outbox (recipient, subject, body) VALUES (?, ?, ?)';

/** The bindings of the Worker fixtures that run the API in workerd. */
export interface FixtureEnvironment {
  APP_ORIGIN: string;
  DB: D1DatabaseLike;
  IDENTIFIER_KEY: string;
  PASSWORD_ITERATIONS: string;
}

/** The API on D1, with emails written to the `test_outbox` table and no file storage. */
export function fixtureApplication(
  environment: FixtureEnvironment,
): Application {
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
