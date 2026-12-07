import { createWorkerApi } from '../infrastructure/cloudflare/worker-api.ts';
import { workerRequestContext } from '../infrastructure/cloudflare/worker-api.ts';
import type { D1DatabaseLike } from '../infrastructure/sql/d1-database.ts';

const INSERT_OUTBOX_SQL =
  'INSERT INTO test_outbox (recipient, subject, body) VALUES (?, ?, ?)';

interface FixtureEnvironment {
  APP_ORIGIN: string;
  DB: D1DatabaseLike;
  IDENTIFIER_KEY: string;
  PASSWORD_ITERATIONS: string;
}

export default {
  fetch(request: Request, environment: FixtureEnvironment): Promise<Response> {
    const api = createWorkerApi({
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
      identifierKey: environment.IDENTIFIER_KEY,
      passwordIterations: Number(environment.PASSWORD_ITERATIONS),
    });

    return api(request, workerRequestContext(request));
  },
};
