import { beforeEach, describe, expect, it } from 'vitest';

import { createUser, signIn } from './testing/account-helpers.ts';
import type { TestUser } from './testing/account-helpers.ts';
import { createHarness, createMemoryDatabase } from './testing/auth-harness.ts';
import type { Harness } from './testing/auth-harness.ts';

const DEFAULTS = {
  dateFormat: 'DD/MM/YYYY',
  locale: 'pt-PT',
  theme: 'ledger',
  timeZone: 'Europe/Lisbon',
};

describe('user preferences and account settings', () => {
  let harness: Harness;
  let owner: TestUser;
  let guest: TestUser;
  let outsider: TestUser;

  function patch(
    path: string,
    body: unknown,
    user: TestUser,
  ): Promise<Response> {
    return harness.send('PATCH', path, body, { cookie: user.cookie });
  }

  beforeEach(async () => {
    harness = createHarness(createMemoryDatabase());
    owner = await createUser(harness, 'owner@example.test', '198.51.100.1');
    guest = await createUser(harness, 'guest@example.test', '198.51.100.2');
    outsider = await createUser(harness, 'other@example.test', '198.51.100.3');

    await harness.post(
      `/accounts/${owner.accountId}/invitations`,
      { email: guest.email },
      { cookie: owner.cookie },
    );
    await harness.post(
      '/invitations/accept',
      { token: harness.lastToken() },
      { clientAddress: guest.clientAddress, cookie: guest.cookie },
    );
  });

  it('gives a new user the Portuguese defaults and the Ledger theme', async () => {
    const response = await harness.get('/me/preferences', owner.cookie);

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({ data: DEFAULTS });
  });

  it('saves a partial change and returns it in a later session', async () => {
    const changed = await patch(
      '/me/preferences',
      { dateFormat: 'YYYY-MM-DD', theme: 'dark' },
      owner,
    );

    expect(changed.status).toBe(200);
    expect((await changed.json()).data).toEqual({
      ...DEFAULTS,
      dateFormat: 'YYYY-MM-DD',
      theme: 'dark',
    });

    await patch('/me/preferences', { timeZone: 'Atlantic/Azores' }, owner);

    const later = await harness.get(
      '/me/preferences',
      await signIn(harness, owner),
    );

    expect((await later.json()).data).toEqual({
      dateFormat: 'YYYY-MM-DD',
      locale: 'pt-PT',
      theme: 'dark',
      timeZone: 'Atlantic/Azores',
    });
    expect(
      (await (await harness.get('/me/preferences', guest.cookie)).json()).data,
    ).toEqual(DEFAULTS);
  });

  it('rejects unknown, invalid, and empty preference changes', async () => {
    for (const [body, field, code] of [
      [{ theme: 'neon' }, 'theme', 'INVALID'],
      [{ locale: 'en-GB' }, 'locale', 'INVALID'],
      [{ dateFormat: 'MM/DD/YYYY' }, 'dateFormat', 'INVALID'],
      [{ timeZone: 'Mars/Olympus' }, 'timeZone', 'INVALID'],
      [{ timeZone: 5 }, 'timeZone', 'INVALID'],
      [{ currency: 'USD' }, 'currency', 'UNKNOWN_FIELD'],
      [{}, 'body', 'REQUIRED'],
    ] as const) {
      const response = await patch('/me/preferences', body, owner);

      expect(response.status).toBe(422);
      expect((await response.json()).error.details.fields).toEqual([
        { code, field },
      ]);
    }

    expect(
      (await (await harness.get('/me/preferences', owner.cookie)).json()).data,
    ).toEqual(DEFAULTS);
  });

  it('requires a session and the application origin for preferences', async () => {
    expect((await harness.get('/me/preferences')).status).toBe(401);
    expect(
      (
        await harness.send(
          'PATCH',
          '/me/preferences',
          { theme: 'dark' },
          { cookie: owner.cookie, origin: 'https://evil.example' },
        )
      ).status,
    ).toBe(403);
  });

  it('lets only the owner read and change the account name', async () => {
    const path = `/accounts/${owner.accountId}/settings`;

    expect(await (await harness.get(path, owner.cookie)).json()).toEqual({
      data: { name: null },
    });

    harness.advance(1);

    const changed = await patch(path, { name: '  Casas do Porto  ' }, owner);

    expect(changed.status).toBe(200);
    expect(await changed.json()).toEqual({ data: { name: 'Casas do Porto' } });
    expect((await harness.get(path, guest.cookie)).status).toBe(403);
    expect((await patch(path, { name: 'Outra' }, guest)).status).toBe(403);
    expect((await harness.get(path, outsider.cookie)).status).toBe(404);
    expect((await patch(path, { name: 'Outra' }, outsider)).status).toBe(404);

    const listed = await harness.get('/accounts', guest.cookie);
    const names = (await listed.json()).data.map(
      (account: { name: string | null }) => account.name,
    );

    expect(names.sort()).toEqual(['Casas do Porto', null]);

    const activity = await harness.get(
      `/accounts/${owner.accountId}/activity`,
      owner.cookie,
    );

    expect((await activity.json()).data[0]).toMatchObject({
      action: 'account_settings_changed',
      actorUserId: owner.userId,
      resourceType: 'account',
    });
  });

  it('rejects an invalid account name', async () => {
    const path = `/accounts/${owner.accountId}/settings`;

    for (const [body, field, code] of [
      [{}, 'name', 'REQUIRED'],
      [{ name: '   ' }, 'name', 'INVALID'],
      [{ name: 7 }, 'name', 'INVALID'],
      [{ name: 'a'.repeat(101) }, 'name', 'INVALID'],
      [{ name: 'Conta', plan: 'pro' }, 'plan', 'UNKNOWN_FIELD'],
    ] as const) {
      const response = await patch(path, body, owner);

      expect(response.status).toBe(422);
      expect((await response.json()).error.details.fields).toEqual([
        { code, field },
      ]);
    }

    expect((await patch(path, { name: 'a'.repeat(100) }, owner)).status).toBe(
      200,
    );
  });
});
