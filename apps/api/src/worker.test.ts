import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  TEST_APP_ORIGIN,
  TEST_BASE_URL,
  TEST_PASSWORD,
  TEST_WORKER_SETTINGS,
  startWorker,
} from './testing/index.ts';
import type { WorkerRuntime } from './testing/index.ts';

// PROD until it is configured: only the environment name is set, and no database is bound.
const UNCONFIGURED_SETTINGS = { RENT_HUB_ENV: 'prod' };

describe('the Worker entry without its configuration', () => {
  let runtime: WorkerRuntime;

  beforeAll(async () => {
    runtime = await startWorker(UNCONFIGURED_SETTINGS, { database: false });
  }, 30_000);

  afterAll(async () => {
    await runtime?.worker.dispose();
  });

  it('still answers the health check', async () => {
    const response = await runtime.worker.dispatchFetch(
      'http://localhost/api/v1/health',
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: { status: 'ok' } });
  });

  it('answers every other route with a safe 503', async () => {
    for (const [url, method] of [
      ['http://localhost/api/v1/auth/login', 'POST'],
      ['http://localhost/api/v1/me', 'GET'],
      ['http://localhost/missing', 'GET'],
    ]) {
      const response = await runtime.worker.dispatchFetch(url, { method });

      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({
        error: {
          code: 'SERVICE_UNAVAILABLE',
          message: 'The service is not available yet.',
          requestId: response.headers.get('x-request-id'),
        },
      });
    }
  });

  it('does not run the scheduled purge', async () => {
    expect(await runtime.scheduled()).toBe(500);
  });
});

describe('the Worker entry with Cloudflare email delivery', () => {
  let runtime: WorkerRuntime;

  beforeAll(async () => {
    runtime = await startWorker(
      {
        ...TEST_WORKER_SETTINGS,
        EMAIL_DELIVERY: 'cloudflare',
        EMAIL_FROM: 'noreply@rent-hub.example',
      },
      { sendEmail: true },
    );
  }, 30_000);

  afterAll(async () => {
    await runtime?.worker.dispose();
  });

  it('sends the confirmation email through the send_email binding', async () => {
    const response = await runtime.worker.dispatchFetch(
      `${TEST_BASE_URL}/auth/register`,
      {
        body: JSON.stringify({
          email: 'family@example.test',
          password: TEST_PASSWORD,
        }),
        headers: {
          'content-type': 'application/json',
          origin: TEST_APP_ORIGIN,
        },
        method: 'POST',
      },
    );

    expect(response.status).toBe(202);

    const outbox = await (
      await runtime.worker.getD1Database('DB')
    )
      .prepare('SELECT count(*) AS emails FROM email_outbox')
      .first<{ emails: number }>();

    expect(outbox).toEqual({ emails: 0 });
  }, 30_000);
});
