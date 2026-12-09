import { beforeEach, describe, expect, it } from 'vitest';
import { SecondsPerEnum } from '@rent-hub/contracts';

import { createAccountService } from './application/accounts/account-service.ts';
import { AREAS } from './domain/access.ts';
import { createSqlAccountRepository } from './infrastructure/sql/sql-account-repository.ts';
import type { SqlDatabase } from './infrastructure/sql/sql-database.ts';
import { createUser } from './testing/account-helpers.ts';
import type { TestUser } from './testing/account-helpers.ts';
import { createHarness, createMemoryDatabase } from './testing/auth-harness.ts';
import type { Harness } from './testing/auth-harness.ts';

const VIEWER_EVERYWHERE = Object.fromEntries(
  AREAS.map((area) => [area, 'viewer']),
);

describe('accounts, invitations, and access', () => {
  let database: SqlDatabase;
  let harness: Harness;
  let owner: TestUser;
  let guest: TestUser;
  let outsider: TestUser;

  async function invite(
    email: string,
    access?: Record<string, string>,
  ): Promise<Response> {
    return harness.post(
      `/accounts/${owner.accountId}/invitations`,
      access ? { access, email } : { email },
      { cookie: owner.cookie },
    );
  }

  async function join(
    user: TestUser,
    access?: Record<string, string>,
  ): Promise<void> {
    await invite(user.email, access);

    const accepted = await harness.post(
      '/invitations/accept',
      { token: harness.lastToken() },
      { clientAddress: user.clientAddress, cookie: user.cookie },
    );

    expect(accepted.status).toBe(200);
  }

  beforeEach(async () => {
    database = createMemoryDatabase();
    harness = createHarness(database);
    owner = await createUser(harness, 'owner@example.test', '198.51.100.1');
    guest = await createUser(harness, 'guest@example.test', '198.51.100.2');
    outsider = await createUser(harness, 'other@example.test', '198.51.100.3');
  });

  it('invites with Viewer in every area by default and lets the invited user accept', async () => {
    const invited = await invite('  Guest@Example.test ');
    const invitation = (await invited.json()).data;

    expect(invited.status).toBe(201);
    expect(invitation).toMatchObject({
      access: VIEWER_EVERYWHERE,
      email: guest.email,
      expired: false,
    });
    expect(harness.emails.at(-1)?.to).toBe(guest.email);
    expect(harness.emails.at(-1)?.text).toContain('/accept-invitation#token=');

    const pending = await harness.get(
      `/accounts/${owner.accountId}/invitations`,
      owner.cookie,
    );

    expect((await pending.json()).data).toEqual([invitation]);

    const accepted = await harness.post(
      '/invitations/accept',
      { token: harness.lastToken() },
      { cookie: guest.cookie },
    );

    expect(accepted.status).toBe(200);
    expect(await accepted.json()).toEqual({
      data: { accountId: owner.accountId },
    });

    const accounts = await harness.get('/accounts', guest.cookie);

    const listed = await accounts.json();

    expect(listed.page).toEqual({ nextCursor: null });
    expect(listed.data).toHaveLength(2);
    expect(listed).toEqual({
      data: expect.arrayContaining([
        {
          access: Object.fromEntries(AREAS.map((area) => [area, 'editor'])),
          id: guest.accountId,
          name: null,
          role: 'owner',
        },
        {
          access: VIEWER_EVERYWHERE,
          id: owner.accountId,
          name: null,
          role: 'member',
        },
      ]),
      page: { nextCursor: null },
    });

    const members = await harness.get(
      `/accounts/${owner.accountId}/members`,
      owner.cookie,
    );
    const list = (await members.json()).data;

    expect(list.map((member: { email: string }) => member.email)).toEqual([
      owner.email,
      guest.email,
    ]);
    expect(list[0].role).toBe('owner');
    expect(list[1]).toMatchObject({
      access: VIEWER_EVERYWHERE,
      role: 'member',
      userId: guest.userId,
    });
    expect(
      (
        await (
          await harness.get(
            `/accounts/${owner.accountId}/invitations`,
            owner.cookie,
          )
        ).json()
      ).data,
    ).toEqual([]);
  });

  it('applies the access the owner chose for each area', async () => {
    await join(guest, { documents: 'no_access', payments: 'editor' });

    const access = await harness.get(
      `/accounts/${owner.accountId}/access`,
      guest.cookie,
    );

    expect(await access.json()).toEqual({
      data: {
        access: {
          ...VIEWER_EVERYWHERE,
          documents: 'no_access',
          payments: 'editor',
        },
        role: 'member',
      },
    });

    const invalid = await invite('someone@example.test', {
      payments: 'administrator',
      spaceships: 'viewer',
    });

    expect(invalid.status).toBe(422);
    expect((await invalid.json()).error.details.fields).toEqual([
      { code: 'INVALID', field: 'access.payments' },
      { code: 'UNKNOWN_FIELD', field: 'access.spaceships' },
    ]);
  });

  it('rejects duplicate, self, and existing-member invitations', async () => {
    expect((await invite(guest.email)).status).toBe(201);

    const duplicate = await invite(guest.email);

    expect(duplicate.status).toBe(409);
    expect((await duplicate.json()).error.code).toBe('INVITATION_PENDING');

    const self = await invite(owner.email);

    expect(self.status).toBe(422);

    await harness.post(
      '/invitations/accept',
      { token: harness.lastToken() },
      { cookie: guest.cookie },
    );

    const member = await invite(guest.email);

    expect(member.status).toBe(409);
    expect((await member.json()).error.code).toBe('ALREADY_MEMBER');
    expect((await invite('not-an-email')).status).toBe(422);
    expect((await invite('unregistered@example.test')).status).toBe(201);
  });

  it('accepts an invitation only once, only for the invited address, and only while valid', async () => {
    await invite(guest.email);

    const token = harness.lastToken();
    const anonymous = await harness.post('/invitations/accept', { token });
    const wrongUser = await harness.post(
      '/invitations/accept',
      { token },
      { cookie: outsider.cookie },
    );

    expect(anonymous.status).toBe(401);
    expect(wrongUser.status).toBe(403);
    expect((await wrongUser.json()).error.code).toBe(
      'INVITATION_EMAIL_MISMATCH',
    );
    expect(JSON.stringify(await anonymous.json())).not.toContain(guest.email);

    harness.advance(7 * SecondsPerEnum.DAY + 1);

    const guestAgain = await harness.post('/auth/login', {
      email: guest.email,
      password: 'correct horse battery',
    });
    const ownerAgain = await harness.post('/auth/login', {
      email: owner.email,
      password: 'correct horse battery',
    });

    guest.cookie = guestAgain.headers.getSetCookie()[0].split(';')[0];
    owner.cookie = ownerAgain.headers.getSetCookie()[0].split(';')[0];

    const expired = await harness.post(
      '/invitations/accept',
      { token },
      { cookie: guest.cookie },
    );

    expect(expired.status).toBe(400);
    expect((await expired.json()).error.code).toBe('CHALLENGE_INVALID');

    const listed = await harness.get(
      `/accounts/${owner.accountId}/invitations`,
      owner.cookie,
    );

    expect((await listed.json()).data[0].expired).toBe(true);
    expect((await invite(guest.email)).status).toBe(201);

    const fresh = harness.lastToken();

    expect(
      (
        await harness.post(
          '/invitations/accept',
          { token: fresh },
          { cookie: guest.cookie },
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await harness.post(
          '/invitations/accept',
          { token: fresh },
          { cookie: guest.cookie },
        )
      ).status,
    ).toBe(400);
  });

  it('resends with a new link, limits resends, and revokes', async () => {
    const invitation = (await (await invite(guest.email)).json()).data;
    const first = harness.lastToken();
    const path = `/accounts/${owner.accountId}/invitations/${invitation.id}`;

    harness.advance(SecondsPerEnum.DAY);

    const ownerAgain = await harness.post('/auth/login', {
      email: owner.email,
      password: 'correct horse battery',
    });

    owner.cookie = ownerAgain.headers.getSetCookie()[0].split(';')[0];

    const resent = await harness.post(
      `${path}/resend`,
      {},
      { cookie: owner.cookie },
    );
    const second = harness.lastToken();

    expect(resent.status).toBe(200);
    expect((await resent.json()).data.expiresAt > invitation.expiresAt).toBe(
      true,
    );
    expect(second).not.toBe(first);

    const guestAgain = await harness.post('/auth/login', {
      email: guest.email,
      password: 'correct horse battery',
    });

    guest.cookie = guestAgain.headers.getSetCookie()[0].split(';')[0];

    expect(
      (
        await harness.post(
          '/invitations/accept',
          { token: first },
          { cookie: guest.cookie },
        )
      ).status,
    ).toBe(400);

    await harness.post(`${path}/resend`, {}, { cookie: owner.cookie });
    await harness.post(`${path}/resend`, {}, { cookie: owner.cookie });

    const limited = await harness.post(
      `${path}/resend`,
      {},
      { cookie: owner.cookie },
    );

    expect(limited.status).toBe(429);

    const token = harness.lastToken();
    const revoked = await harness.send('DELETE', path, undefined, {
      cookie: owner.cookie,
    });

    expect(revoked.status).toBe(204);
    expect(
      (
        await harness.post(
          '/invitations/accept',
          { token },
          { cookie: guest.cookie },
        )
      ).status,
    ).toBe(400);
    expect(
      (await harness.send('DELETE', path, undefined, { cookie: owner.cookie }))
        .status,
    ).toBe(404);
  });

  it('keeps member administration to the owner', async () => {
    await join(
      guest,
      Object.fromEntries(AREAS.map((area) => [area, 'editor'])),
    );

    const base = `/accounts/${owner.accountId}`;
    const members = await harness.get(`${base}/members`, guest.cookie);
    const invitations = await harness.get(`${base}/invitations`, guest.cookie);
    const invited = await harness.post(
      `${base}/invitations`,
      { email: 'friend@example.test' },
      { cookie: guest.cookie },
    );
    const patched = await harness.send(
      'PATCH',
      `${base}/members/${guest.userId}`,
      { access: { payments: 'editor' } },
      { cookie: guest.cookie },
    );

    expect(members.status).toBe(403);
    expect((await members.json()).error.code).toBe('FORBIDDEN');
    expect(invitations.status).toBe(403);
    expect(invited.status).toBe(403);
    expect(patched.status).toBe(403);
    expect(harness.emails.at(-1)?.to).not.toBe('friend@example.test');
  });

  it('hides an account from non-members and rejects malformed identifiers', async () => {
    const base = `/accounts/${owner.accountId}`;

    for (const path of ['/access', '/members', '/invitations']) {
      const response = await harness.get(`${base}${path}`, outsider.cookie);

      expect(response.status).toBe(404);
      expect((await response.json()).error.code).toBe('NOT_FOUND');
    }

    expect(
      (
        await harness.post(
          `${base}/invitations`,
          { email: 'friend@example.test' },
          { cookie: outsider.cookie },
        )
      ).status,
    ).toBe(404);
    expect(
      (await harness.get('/accounts/does-not-exist/access', owner.cookie))
        .status,
    ).toBe(404);
    expect(
      (await harness.get('/accounts/bad%20id/access', owner.cookie)).status,
    ).toBe(400);
    expect((await harness.get(`${base}/access`)).status).toBe(401);
    expect(
      (
        await harness.post(
          `${base}/invitations`,
          { email: 'friend@example.test' },
          { cookie: owner.cookie, origin: 'https://evil.example' },
        )
      ).status,
    ).toBe(403);
  });

  it('changes a member\u2019s access and protects the owner and other accounts', async () => {
    await join(guest);

    const path = `/accounts/${owner.accountId}/members`;
    const changed = await harness.send(
      'PATCH',
      `${path}/${guest.userId}`,
      { access: { documents: 'no_access', payments: 'editor' } },
      { cookie: owner.cookie },
    );

    expect(changed.status).toBe(200);
    expect((await changed.json()).data.access).toEqual({
      ...VIEWER_EVERYWHERE,
      documents: 'no_access',
      payments: 'editor',
    });

    const ownOwner = await harness.send(
      'PATCH',
      `${path}/${owner.userId}`,
      { access: { payments: 'no_access' } },
      { cookie: owner.cookie },
    );
    const stranger = await harness.send(
      'PATCH',
      `${path}/${outsider.userId}`,
      { access: { payments: 'editor' } },
      { cookie: owner.cookie },
    );
    const crossAccount = await harness.send(
      'PATCH',
      `/accounts/${outsider.accountId}/members/${guest.userId}`,
      { access: { payments: 'editor' } },
      { cookie: owner.cookie },
    );
    const empty = await harness.send(
      'PATCH',
      `${path}/${guest.userId}`,
      { access: {} },
      { cookie: owner.cookie },
    );

    expect(ownOwner.status).toBe(409);
    expect((await ownOwner.json()).error.code).toBe('OWNER_CANNOT_CHANGE');
    expect(stranger.status).toBe(404);
    expect(crossAccount.status).toBe(404);
    expect(empty.status).toBe(422);

    const outsiderAccess = await database.query({
      sql: 'SELECT count(*) AS total FROM membership_area_access WHERE user_id = ?',
      values: [outsider.userId],
    });

    expect(outsiderAccess).toEqual([{ total: 0 }]);
  });

  it('removes members, lets a member leave, and never removes the owner', async () => {
    await join(guest);
    await join(outsider);

    const path = `/accounts/${owner.accountId}/members`;
    const remove = (target: TestUser, actor: TestUser): Promise<Response> =>
      harness.send('DELETE', `${path}/${target.userId}`, undefined, {
        cookie: actor.cookie,
      });

    expect((await remove(outsider, guest)).status).toBe(403);
    expect((await remove(owner, guest)).status).toBe(403);
    expect((await remove(owner, owner)).status).toBe(409);
    expect((await remove(guest, guest)).status).toBe(204);
    expect(
      (await harness.get(`/accounts/${owner.accountId}/access`, guest.cookie))
        .status,
    ).toBe(404);
    expect((await remove(outsider, owner)).status).toBe(204);
    expect((await remove(outsider, owner)).status).toBe(404);

    const accounts = await harness.get('/accounts', outsider.cookie);

    expect((await accounts.json()).data).toHaveLength(1);
  });

  it('authorizes each access level per area for reads and writes', async () => {
    await join(guest, { documents: 'no_access', payments: 'editor' });

    const service = createAccountService({
      appOrigin: 'https://app.rent-hub.test',
      clock: { now: () => new Date() },
      emailSender: { send: () => Promise.resolve() },
      rateLimiter: {
        count: () => Promise.resolve(0),
        increment: () => Promise.resolve(1),
      },
      repository: createSqlAccountRepository(database),
      secrets: {
        createId: () => 'id',
        createToken: () => 'token',
        hashIdentifier: (value) => Promise.resolve(value),
        hashToken: (value) => Promise.resolve(value),
      },
    });
    const as = (user: TestUser) => ({
      email: user.email,
      sessionId: 'session',
      userId: user.userId,
    });
    const account = owner.accountId;

    await expect(
      service.authorizeArea(as(guest), account, 'properties', 'read'),
    ).resolves.toMatchObject({ role: 'member' });
    await expect(
      service.authorizeArea(as(guest), account, 'properties', 'write'),
    ).rejects.toMatchObject({ reason: 'forbidden' });
    await expect(
      service.authorizeArea(as(guest), account, 'payments', 'write'),
    ).resolves.toBeDefined();
    await expect(
      service.authorizeArea(as(guest), account, 'documents', 'read'),
    ).rejects.toMatchObject({ reason: 'forbidden' });
    await expect(
      service.authorizeArea(as(owner), account, 'documents', 'write'),
    ).resolves.toMatchObject({ role: 'owner' });
    await expect(
      service.authorizeArea(as(outsider), account, 'properties', 'read'),
    ).rejects.toMatchObject({ reason: 'not_found' });
    await expect(
      service.authorizeArea(as(guest), outsider.accountId, 'payments', 'read'),
    ).rejects.toMatchObject({ reason: 'not_found' });
  });
});
