import { Miniflare } from 'miniflare';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createUser, signIn } from '../../testing/account-helpers.ts';
import {
  createHarness,
  sessionCookieFrom,
} from '../../testing/auth-harness.ts';
import { applyMigrationsToD1 } from '../../testing/d1.ts';
import {
  CREATE_TEST_NOTES_SQL,
  TEST_NOTE_LIFECYCLE,
  TEST_NOTE_TYPE,
  deleteTestNote,
} from '../../testing/test-notes.ts';

import { createD1Database } from './d1-database.ts';
import type { SqlDatabase } from './sql-database.ts';

describe('authentication persistence in local D1', () => {
  let worker: Miniflare;
  let database: SqlDatabase;

  beforeAll(async () => {
    worker = new Miniflare({
      compatibilityDate: '2026-07-30',
      d1Databases: ['DB'],
      modules: true,
      script: 'export default { fetch() { return new Response("ok") } }',
    });

    const d1 = await worker.getD1Database('DB');

    await applyMigrationsToD1(d1);

    database = createD1Database(d1);
  }, 30_000);

  afterAll(async () => {
    await worker?.dispose();
  });

  it('runs the sign-up, sign-in, and recovery flow against D1', async () => {
    const harness = createHarness(database);
    const credentials = {
      email: 'd1@example.test',
      password: 'correct horse battery',
    };

    expect((await harness.post('/auth/register', credentials)).status).toBe(
      202,
    );
    expect((await harness.post('/auth/register', credentials)).status).toBe(
      202,
    );

    const token = harness.lastToken();

    expect(
      (await harness.post('/auth/email-verification/confirm', { token }))
        .status,
    ).toBe(204);
    expect(
      (await harness.post('/auth/email-verification/confirm', { token }))
        .status,
    ).toBe(400);

    const signedIn = await harness.post('/auth/login', credentials);
    const cookie = sessionCookieFrom(signedIn);
    const profile = await harness.get('/me', cookie);

    expect(signedIn.status).toBe(200);
    expect((await profile.json()).data.accounts).toEqual([
      { id: expect.any(String), role: 'owner' },
    ]);

    harness.advance(120);
    await harness.post('/auth/password-reset/request', {
      email: credentials.email,
    });

    const reset = await harness.post('/auth/password-reset/confirm', {
      password: 'another long passphrase',
      token: harness.lastToken(),
    });

    expect(reset.status).toBe(204);
    expect((await harness.get('/me', cookie)).status).toBe(401);
    expect((await harness.post('/auth/login', credentials)).status).toBe(401);

    const users = await database.query({
      sql: 'SELECT count(*) AS total FROM user_credentials',
      values: [],
    });

    expect(users).toEqual([{ total: 1 }]);
  }, 30_000);

  it('invites, accepts, changes access, and removes a member in D1', async () => {
    const harness = createHarness(database);
    const owner = await createUser(
      harness,
      'd1-owner@example.test',
      '192.0.2.1',
    );
    const guest = await createUser(
      harness,
      'd1-guest@example.test',
      '192.0.2.2',
    );
    const base = `/accounts/${owner.accountId}`;
    const invited = await harness.post(
      `${base}/invitations`,
      { access: { payments: 'editor' }, email: guest.email },
      { cookie: owner.cookie },
    );

    expect(invited.status).toBe(201);
    expect(
      (
        await harness.post(
          `${base}/invitations`,
          { email: guest.email },
          { cookie: owner.cookie },
        )
      ).status,
    ).toBe(409);

    const token = harness.lastToken();

    expect(
      (
        await harness.post(
          '/invitations/accept',
          { token },
          { cookie: guest.cookie },
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await harness.post(
          '/invitations/accept',
          { token },
          { cookie: guest.cookie },
        )
      ).status,
    ).toBe(400);

    const changed = await harness.send(
      'PATCH',
      `${base}/members/${guest.userId}`,
      { access: { documents: 'no_access' } },
      { cookie: owner.cookie },
    );
    const access = (await changed.json()).data.access;

    expect(access.documents).toBe('no_access');
    expect(access.payments).toBe('editor');
    expect(access.tenants).toBe('viewer');

    const members = await harness.get(`${base}/members`, owner.cookie);

    expect((await members.json()).data).toHaveLength(2);
    expect(
      (
        await harness.send(
          'DELETE',
          `${base}/members/${guest.userId}`,
          undefined,
          { cookie: guest.cookie },
        )
      ).status,
    ).toBe(204);
    expect((await harness.get(`${base}/access`, guest.cookie)).status).toBe(
      404,
    );
  }, 30_000);

  it('counts rate-limit windows in D1', async () => {
    const harness = createHarness(database);

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const failed = await harness.post('/auth/login', {
        email: 'limited@example.test',
        password: 'wrong password value',
      });

      expect(failed.status).toBe(401);
    }

    const blocked = await harness.post('/auth/login', {
      email: 'limited@example.test',
      password: 'wrong password value',
    });

    expect(blocked.status).toBe(429);
  }, 30_000);

  it('deletes, restores, and purges records against D1', async () => {
    await database.batch([{ sql: CREATE_TEST_NOTES_SQL, values: [] }]);

    const harness = createHarness(database, undefined, {
      resources: [TEST_NOTE_LIFECYCLE],
    });
    const owner = await createUser(
      harness,
      'lifecycle@example.test',
      '198.51.100.40',
    );
    const parent = { resourceId: 'parent', resourceType: TEST_NOTE_TYPE };
    const base = {
      accountId: owner.accountId,
      area: 'properties' as const,
      deletedAt: harness.now(),
      deletedByUserId: owner.userId,
    };
    const path = `/accounts/${owner.accountId}/deleted-items`;

    await deleteTestNote(database, { ...base, id: 'child', parent });
    await deleteTestNote(database, { ...base, id: 'parent' });
    await deleteTestNote(database, { ...base, id: 'kept' });

    let cookie = owner.cookie;

    const restore = (id: string): Promise<Response> =>
      harness.post(`${path}/${TEST_NOTE_TYPE}/${id}/restore`, undefined, {
        cookie,
      });

    expect((await restore('child')).status).toBe(409);
    expect((await restore('kept')).status).toBe(204);
    expect((await restore('kept')).status).toBe(404);

    harness.advance(30 * 86_400);

    cookie = await signIn(harness, owner);

    expect((await restore('parent')).status).toBe(404);
    expect(await harness.purgeExpired()).toMatchObject({
      failed: 0,
      purged: 2,
      waiting: 0,
    });
    expect(
      await database.query({ sql: 'SELECT id FROM test_notes', values: [] }),
    ).toEqual([{ id: 'kept' }]);

    const activity = await harness.get(
      `/accounts/${owner.accountId}/activity?limit=2`,
      cookie,
    );
    const page = await activity.json();

    expect(page.data.map((entry: { action: string }) => entry.action)).toEqual([
      'purged',
      'purged',
    ]);
    expect(page.page.nextCursor).not.toBeNull();
  }, 30_000);
});
