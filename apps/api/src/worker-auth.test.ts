import { build } from 'esbuild';
import { Miniflare } from 'miniflare';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { applyMigrationsToD1 } from './testing/d1.ts';
import { TEST_APP_ORIGIN, TEST_BASE_URL } from './testing/fixtures.ts';

describe('authentication in workerd with D1', () => {
  let worker: Miniflare;

  function post(
    path: string,
    body: unknown,
    cookie?: string,
  ): ReturnType<Miniflare['dispatchFetch']> {
    return worker.dispatchFetch(`${TEST_BASE_URL}${path}`, {
      body: JSON.stringify(body),
      headers: {
        'cf-connecting-ip': '203.0.113.20',
        'content-type': 'application/json',
        origin: TEST_APP_ORIGIN,
        ...(cookie ? { cookie } : {}),
      },
      method: 'POST',
    });
  }

  beforeAll(async () => {
    const result = await build({
      bundle: true,
      entryPoints: ['apps/api/src/testing/worker-auth-fixture.ts'],
      format: 'esm',
      platform: 'browser',
      write: false,
    });

    worker = new Miniflare({
      bindings: {
        APP_ORIGIN: TEST_APP_ORIGIN,
        IDENTIFIER_KEY: 'workerd-test-identifier-key',
        PASSWORD_ITERATIONS: '100000',
      },
      compatibilityDate: '2026-07-30',
      d1Databases: ['DB'],
      modules: true,
      script: result.outputFiles[0].text,
      unsafeTriggerHandlers: true,
    });

    const database = await worker.getD1Database('DB');

    await applyMigrationsToD1(database);
    await database.exec(
      'CREATE TABLE test_outbox (recipient TEXT, subject TEXT, body TEXT)',
    );
  }, 30_000);

  afterAll(async () => {
    await worker?.dispose();
  });

  it('runs the whole sign-up and sign-in flow in the Worker runtime', async () => {
    const credentials = {
      email: 'worker@example.test',
      password: 'correct horse battery',
    };
    const registered = await post('/auth/register', credentials);

    expect(registered.status).toBe(202);

    const database = await worker.getD1Database('DB');
    const outbox = await database
      .prepare('SELECT recipient, body FROM test_outbox')
      .all<{ body: string; recipient: string }>();
    const token = /#token=([A-Za-z0-9_-]+)/.exec(outbox.results[0].body)?.[1];

    expect(outbox.results[0].recipient).toBe(credentials.email);
    expect((await post('/auth/login', credentials)).status).toBe(403);
    expect(
      (await post('/auth/email-verification/confirm', { token })).status,
    ).toBe(204);

    const signedIn = await post('/auth/login', credentials);
    const setCookie = signedIn.headers.getSetCookie()[0];
    const cookie = setCookie.split(';')[0];

    expect(signedIn.status).toBe(200);
    expect(setCookie).toContain('HttpOnly; Secure; SameSite=Strict');

    const profile = await worker.dispatchFetch(`${TEST_BASE_URL}/me`, {
      headers: { cookie },
    });

    expect(profile.status).toBe(200);
    expect(await profile.json()).toMatchObject({
      data: { accounts: [{ role: 'owner' }], email: credentials.email },
    });

    const preferences = await worker.dispatchFetch(
      `${TEST_BASE_URL}/me/preferences`,
      {
        body: JSON.stringify({ timeZone: 'Atlantic/Madeira' }),
        headers: {
          'content-type': 'application/json',
          cookie,
          origin: TEST_APP_ORIGIN,
        },
        method: 'PATCH',
      },
    );

    expect(preferences.status).toBe(200);
    expect(
      (
        await worker.dispatchFetch(`${TEST_BASE_URL}/me/preferences`, {
          body: JSON.stringify({ timeZone: 'Mars/Olympus' }),
          headers: {
            'content-type': 'application/json',
            cookie,
            origin: TEST_APP_ORIGIN,
          },
          method: 'PATCH',
        })
      ).status,
    ).toBe(422);
    expect((await post('/auth/logout', {}, cookie)).status).toBe(204);
    expect(
      (
        await worker.dispatchFetch(`${TEST_BASE_URL}/me`, {
          headers: { cookie },
        })
      ).status,
    ).toBe(401);
  }, 30_000);

  it('runs the scheduled purge in the Worker runtime', async () => {
    const database = await worker.getD1Database('DB');

    await database
      .prepare(
        `INSERT INTO activity_logs (id, account_id, action, resource_type, resource_id, occurred_at)
         SELECT 'old-entry', id, 'deleted', 'test', 'x', '2020-01-01T00:00:00.000Z' FROM accounts LIMIT 1`,
      )
      .run();

    const triggered = await worker.dispatchFetch(
      'http://localhost/cdn-cgi/handler/scheduled',
    );

    expect(triggered.status).toBe(200);

    const remaining = await database
      .prepare("SELECT id FROM activity_logs WHERE id = 'old-entry'")
      .all();

    expect(remaining.results).toEqual([]);
  }, 30_000);

  it('rejects a request from another origin in the Worker runtime', async () => {
    const response = await worker.dispatchFetch(`${TEST_BASE_URL}/auth/login`, {
      body: '{}',
      headers: {
        'content-type': 'application/json',
        origin: 'https://evil.example',
      },
      method: 'POST',
    });

    expect(response.status).toBe(403);
  });
});
