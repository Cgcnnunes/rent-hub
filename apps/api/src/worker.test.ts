import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { startWorker } from './testing/index.ts';
import type { WorkerRuntime } from './testing/index.ts';

// PROD until it is configured: only the environment name is set, and no database is bound.
const UNCONFIGURED_SETTINGS = { RENT_HUB_ENV: 'prod' };

describe('the Worker entry without its configuration', () => {
  let runtime: WorkerRuntime;

  beforeAll(async () => {
    runtime = await startWorker(UNCONFIGURED_SETTINGS, false);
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
