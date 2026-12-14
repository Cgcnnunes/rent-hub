import { Response as WorkerResponse } from 'miniflare';
import type { Miniflare } from 'miniflare';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  RENT,
  TEST_APP_ORIGIN,
  TEST_BASE_URL,
  TEST_HOUSE,
  TEST_PASSWORD,
  TEST_TENANT,
  TEST_WORKER_SETTINGS,
  createTestServiceAccount,
  notFoundBody,
  startWorker,
} from './testing/index.ts';
import type { WorkerRuntime } from './testing/index.ts';

const CREDENTIALS = { email: 'worker@example.test', password: TEST_PASSWORD };

const MONTHLY = { amount: RENT, dueDay: 8, frequency: 'monthly' };

const MONTHS_IN_CONTRACT = 12;

const SCANNER_URL = 'https://scanner.example.test';

const TOKEN_URL = 'https://oauth2.googleapis.com/token';

const INFECTED_CONTENT = '%PDF-1.7\ninfected';

interface Json {
  data: Record<string, unknown> & { id: string };
}

// Miniflare's responses give unknown JSON; the global Response types it like the other API tests.
async function readJson<Data>(response: { text(): Promise<string> }): Promise<Data> {
  const data: Data = await new Response(await response.text()).json();

  return data;
}

describe('the deployed Worker entry in workerd with D1', () => {
  let runtime: WorkerRuntime;

  let worker: Miniflare;

  let cookie = '';

  function send(
    method: string,
    path: string,
    body?: unknown,
  ): ReturnType<Miniflare['dispatchFetch']> {
    return worker.dispatchFetch(`${TEST_BASE_URL}${path}`, {
      body: body === undefined ? undefined : JSON.stringify(body),
      headers: {
        'cf-connecting-ip': '203.0.113.20',
        'content-type': 'application/json',
        origin: TEST_APP_ORIGIN,
        ...(cookie ? { cookie } : {}),
      },
      method,
    });
  }

  async function created(path: string, body: unknown): Promise<string> {
    const response = await send('POST', path, body);

    expect(response.status).toBe(201);

    const json = await readJson<Json>(response);

    return json.data.id;
  }

  beforeAll(async () => {
    const account = createTestServiceAccount();

    // Google and the scanner service, as the Worker reaches them.
    runtime = await startWorker(
      {
        ...TEST_WORKER_SETTINGS,
        FILES_LIMIT_BYTES: '1000000',
        SCANNER_KEY: account.key,
        SCANNER_URL,
      },
      {
        files: true,
        async outbound(request) {
          if (request.url === TOKEN_URL) {
            const form = new URLSearchParams(await request.text());

            const { target_audience: audience } = account.verify(form.get('assertion') ?? '');

            return WorkerResponse.json({ id_token: `token-for-${String(audience)}` });
          }

          if (
            request.url !== `${SCANNER_URL}/scan` ||
            request.headers.get('authorization') !== `Bearer token-for-${SCANNER_URL}`
          ) {
            return new WorkerResponse(null, { status: 403 });
          }

          const infected = (await request.text()) === INFECTED_CONTENT;

          return WorkerResponse.json({ verdict: infected ? 'infected' : 'clean' });
        },
      },
    );

    worker = runtime.worker;
  }, 30_000);

  afterAll(async () => {
    await worker?.dispose();
  });

  it('registers, verifies the address from the outbox, and signs in', async () => {
    expect((await send('POST', '/auth/register', CREDENTIALS)).status).toBe(202);

    const database = await worker.getD1Database('DB');
    const outbox = await database
      .prepare('SELECT recipient, body FROM email_outbox')
      .all<{ body: string; recipient: string }>();
    const token = /#token=([A-Za-z0-9_-]+)/.exec(outbox.results[0].body)?.[1];

    expect(outbox.results[0].recipient).toBe(CREDENTIALS.email);
    expect((await send('POST', '/auth/login', CREDENTIALS)).status).toBe(403);
    expect((await send('POST', '/auth/email-verification/confirm', { token })).status).toBe(204);

    const signedIn = await send('POST', '/auth/login', CREDENTIALS);
    const setCookie = signedIn.headers.getSetCookie()[0];

    expect(signedIn.status).toBe(200);
    expect(setCookie).toContain('HttpOnly; Secure; SameSite=Strict');

    cookie = setCookie.split(';')[0];
  }, 30_000);

  it('adds a property, a tenant, a signed contract and its monthly rent', async () => {
    const profile = await send('GET', '/me');
    const me = await readJson<{ data: { accounts: { id: string }[] } }>(profile);
    const account = `/accounts/${me.data.accounts[0].id}`;

    const propertyId = await created(`${account}/properties`, TEST_HOUSE);
    const tenantId = await created(`${account}/tenants`, TEST_TENANT);
    const contractId = await created(`${account}/contracts`, {
      endDate: '2026-12-31',
      propertyId,
      startDate: '2026-01-01',
      tenantIds: [tenantId],
    });

    expect((await send('POST', `${account}/contracts/${contractId}/sign`, {})).status).toBe(200);

    const generated = await send(
      'POST',
      `${account}/contracts/${contractId}/rent/schedule`,
      MONTHLY,
    );
    const json = await readJson<{
      data: { generation: { entries: unknown[] } };
    }>(generated);

    expect(generated.status).toBe(200);
    expect(json.data.generation.entries).toHaveLength(MONTHS_IN_CONTRACT);
  }, 30_000);

  it('keeps a document in R2 only after the scanner service accepted it', async () => {
    const me = await readJson<{ data: { accounts: { id: string }[] } }>(await send('GET', '/me'));
    const account = `/accounts/${me.data.accounts[0].id}`;
    const recordId = await created(`${account}/properties`, TEST_HOUSE);

    const upload = (content: string): ReturnType<Miniflare['dispatchFetch']> =>
      worker.dispatchFetch(
        `${TEST_BASE_URL}${account}/documents?recordType=property&recordId=${recordId}`,
        {
          body: content,
          headers: {
            'content-type': 'application/pdf',
            cookie,
            origin: TEST_APP_ORIGIN,
            'x-document-name': 'recibo.pdf',
          },
          method: 'POST',
        },
      );

    const { FILES: bucket } = await worker.getBindings<{
      FILES: { list(): Promise<{ objects: unknown[] }> };
    }>();

    const refused = await upload(INFECTED_CONTENT);

    expect(refused.status).toBe(422);
    expect(await refused.json()).toMatchObject({ error: { code: 'FILE_REJECTED' } });
    expect((await bucket.list()).objects).toEqual([]);

    const clean = '%PDF-1.7\nclean';

    const saved = await upload(clean);

    expect(saved.status).toBe(201);

    const { data } = await readJson<Json>(saved);

    const download = await send('GET', `${account}/documents/${data.id}/content`);

    expect(await download.text()).toBe(clean);
    expect((await bucket.list()).objects).toHaveLength(1);
  }, 30_000);

  it('runs the scheduled purge', async () => {
    const database = await worker.getD1Database('DB');

    await database
      .prepare(
        `INSERT INTO activity_logs (id, account_id, action, resource_type, resource_id, occurred_at)
         SELECT 'old-entry', id, 'deleted', 'test', 'x', '2020-01-01T00:00:00.000Z' FROM accounts LIMIT 1`,
      )
      .run();

    expect(await runtime.scheduled()).toBe(200);

    const remaining = await database
      .prepare("SELECT id FROM activity_logs WHERE id = 'old-entry'")
      .all();

    expect(remaining.results).toEqual([]);
  }, 30_000);

  it('returns the shared error for unknown routes and methods', async () => {
    for (const [url, method] of [
      ['http://localhost/missing', 'GET'],
      ['http://localhost/api/v1/health', 'POST'],
    ]) {
      const response = await worker.dispatchFetch(url, { method });

      expect(response.status).toBe(404);
      expect(await response.json()).toEqual(notFoundBody(response));
    }
  });

  it('rejects a request from another origin', async () => {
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

  it('checks time zones with the runtime’s own list', async () => {
    expect((await send('PATCH', '/me/preferences', { timeZone: 'Atlantic/Madeira' })).status).toBe(
      200,
    );
    expect((await send('PATCH', '/me/preferences', { timeZone: 'Mars/Olympus' })).status).toBe(422);
  });

  it('signs out', async () => {
    expect((await send('POST', '/auth/logout', {})).status).toBe(204);
    expect((await send('GET', '/me')).status).toBe(401);
  });
});
