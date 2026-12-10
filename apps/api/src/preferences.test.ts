import { beforeEach, describe, expect, it } from 'vitest';

import {
  EXAMPLE_TEST_USERS,
  acceptInvitation,
  createHarness,
  createMemoryDatabase,
  createTestUsers,
  signIn,
} from './testing/index.ts';
import type { Harness, TestUser } from './testing/index.ts';

const DEFAULTS = {
  dateFormat: 'DD/MM/YYYY',
  locale: 'pt-PT',
  notifyOverdueRent: true,
  notifyRenewalReminders: true,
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

  // Sends each change as the owner and expects it refused, naming the one field and why.
  async function expectRefused(
    path: string,
    changes: readonly (readonly [unknown, string, string])[],
  ): Promise<void> {
    for (const [body, field, code] of changes) {
      const response = await patch(path, body, owner);

      expect(response.status).toBe(422);
      expect((await response.json()).error.details.fields).toEqual([
        { code, field },
      ]);
    }
  }

  beforeEach(async () => {
    harness = createHarness(createMemoryDatabase());
    ({ guest, outsider, owner } = await createTestUsers(
      harness,
      EXAMPLE_TEST_USERS,
    ));

    await harness.post(
      `/accounts/${owner.accountId}/invitations`,
      { email: guest.email },
      { cookie: owner.cookie },
    );
    await acceptInvitation(harness, guest);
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
      { dateFormat: 'YYYY-MM-DD', notifyOverdueRent: false, theme: 'dark' },
      owner,
    );

    expect(changed.status).toBe(200);
    expect((await changed.json()).data).toEqual({
      ...DEFAULTS,
      dateFormat: 'YYYY-MM-DD',
      notifyOverdueRent: false,
      theme: 'dark',
    });

    await patch('/me/preferences', { timeZone: 'Atlantic/Azores' }, owner);

    const later = await harness.get(
      '/me/preferences',
      await signIn(harness, owner),
    );

    expect((await later.json()).data).toEqual({
      ...DEFAULTS,
      dateFormat: 'YYYY-MM-DD',
      notifyOverdueRent: false,
      theme: 'dark',
      timeZone: 'Atlantic/Azores',
    });
    expect(
      (await (await harness.get('/me/preferences', guest.cookie)).json()).data,
    ).toEqual(DEFAULTS);
  });

  it('rejects unknown, invalid, and empty preference changes', async () => {
    await expectRefused('/me/preferences', [
      [{ theme: 'neon' }, 'theme', 'INVALID'],
      [{ locale: 'en-GB' }, 'locale', 'INVALID'],
      [{ dateFormat: 'MM/DD/YYYY' }, 'dateFormat', 'INVALID'],
      [{ timeZone: 'Mars/Olympus' }, 'timeZone', 'INVALID'],
      [{ timeZone: 5 }, 'timeZone', 'INVALID'],
      [{ notifyOverdueRent: 'no' }, 'notifyOverdueRent', 'INVALID'],
      [{ notifyRenewalReminders: null }, 'notifyRenewalReminders', 'INVALID'],
      [{ currency: 'USD' }, 'currency', 'UNKNOWN_FIELD'],
      [{}, 'body', 'REQUIRED'],
    ] as const);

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

    await expectRefused(path, [
      [{}, 'name', 'REQUIRED'],
      [{ name: '   ' }, 'name', 'INVALID'],
      [{ name: 7 }, 'name', 'INVALID'],
      [{ name: 'a'.repeat(101) }, 'name', 'INVALID'],
      [{ name: 'Conta', plan: 'pro' }, 'plan', 'UNKNOWN_FIELD'],
    ] as const);

    expect((await patch(path, { name: 'a'.repeat(100) }, owner)).status).toBe(
      200,
    );
  });
});
