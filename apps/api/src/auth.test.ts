import { beforeEach, describe, expect, it } from 'vitest';
import { SecondsPerEnum } from '@rent-hub/contracts';

import {
  createHarness,
  createMemoryDatabase,
  sessionCookieFrom,
} from './testing/auth-harness.ts';
import type { Harness } from './testing/auth-harness.ts';
import { TEST_PASSWORD } from './testing/fixtures.ts';

const EMAIL = 'landlord@example.test';
const NEW_PASSWORD = 'another long passphrase';
async function registerVerified(
  harness: Harness,
  email = EMAIL,
  password = TEST_PASSWORD,
): Promise<void> {
  await harness.post('/auth/register', { email, password });
  await harness.post('/auth/email-verification/confirm', {
    token: harness.lastToken(),
  });
}

async function login(
  harness: Harness,
  email = EMAIL,
  password = TEST_PASSWORD,
): Promise<string> {
  const response = await harness.post('/auth/login', { email, password });

  expect(response.status).toBe(200);

  return sessionCookieFrom(response);
}

describe('authentication', () => {
  let harness: Harness;

  beforeEach(() => {
    harness = createHarness(createMemoryDatabase());
  });

  it('registers, verifies, signs in, reads the profile, and signs out', async () => {
    const registered = await harness.post('/auth/register', {
      email: '  Landlord@Example.test ',
      password: TEST_PASSWORD,
    });

    expect(registered.status).toBe(202);
    expect(await registered.json()).toEqual({ data: { status: 'accepted' } });
    expect(harness.emails).toHaveLength(1);
    expect(harness.emails[0].to).toBe(EMAIL);
    expect(harness.emails[0].text).toContain(
      'https://app.rent-hub.test/verify-email#token=',
    );

    const early = await harness.post('/auth/login', {
      email: EMAIL,
      password: TEST_PASSWORD,
    });

    expect(early.status).toBe(403);
    expect((await early.json()).error.code).toBe('EMAIL_NOT_VERIFIED');
    expect(early.headers.getSetCookie()).toEqual([]);

    const confirmed = await harness.post('/auth/email-verification/confirm', {
      token: harness.lastToken(),
    });

    expect(confirmed.status).toBe(204);

    const signedIn = await harness.post('/auth/login', {
      email: EMAIL,
      password: TEST_PASSWORD,
    });
    const [setCookie] = signedIn.headers.getSetCookie();

    expect(signedIn.status).toBe(200);
    expect(signedIn.headers.get('cache-control')).toBe('no-store');
    expect(setCookie).toMatch(
      /^__Host-rent_hub_session=[A-Za-z0-9_-]{43}; Path=\/; HttpOnly; Secure; SameSite=Strict; Max-Age=604800$/,
    );

    const { data } = await signedIn.json();
    const cookie = sessionCookieFrom(signedIn);
    const profile = await harness.get('/me', cookie);

    expect(data.user.email).toBe(EMAIL);
    expect(profile.status).toBe(200);
    expect(await profile.json()).toEqual({
      data: {
        accounts: [{ id: expect.any(String), role: 'owner' }],
        email: EMAIL,
        id: data.user.id,
      },
    });

    const signedOut = await harness.post('/auth/logout', {}, { cookie });

    expect(signedOut.status).toBe(204);
    expect(signedOut.headers.getSetCookie()[0]).toContain('Max-Age=0');
    expect((await harness.get('/me', cookie)).status).toBe(401);
  });

  it('rejects a replayed, replaced, or expired verification challenge', async () => {
    await harness.post('/auth/register', {
      email: EMAIL,
      password: TEST_PASSWORD,
    });

    const first = harness.lastToken();

    harness.advance(2 * SecondsPerEnum.MINUTE);
    await harness.post('/auth/email-verification/resend', { email: EMAIL });

    const second = harness.lastToken();

    expect(second).not.toBe(first);

    const replaced = await harness.post('/auth/email-verification/confirm', {
      token: first,
    });

    expect(replaced.status).toBe(400);
    expect((await replaced.json()).error.code).toBe('CHALLENGE_INVALID');

    harness.advance(SecondsPerEnum.DAY + 1);

    const expired = await harness.post('/auth/email-verification/confirm', {
      token: second,
    });

    expect(expired.status).toBe(400);

    await harness.post('/auth/email-verification/resend', { email: EMAIL });

    const third = harness.lastToken();

    expect(
      (await harness.post('/auth/email-verification/confirm', { token: third }))
        .status,
    ).toBe(204);
    expect(
      (await harness.post('/auth/email-verification/confirm', { token: third }))
        .status,
    ).toBe(400);
  });

  it('answers identically for known and unknown addresses', async () => {
    await registerVerified(harness);
    harness.advance(2 * SecondsPerEnum.MINUTE);

    const duplicate = await harness.post('/auth/register', {
      email: EMAIL,
      password: NEW_PASSWORD,
    });

    expect(duplicate.status).toBe(202);
    expect(await duplicate.json()).toEqual({ data: { status: 'accepted' } });
    expect(harness.emails.at(-1)?.subject).toBe('Rent Hub: já tem uma conta');
    await login(harness);

    const sent = harness.emails.length;
    const unknownReset = await harness.post('/auth/password-reset/request', {
      email: 'nobody@example.test',
    });
    const unknownResend = await harness.post(
      '/auth/email-verification/resend',
      { email: 'nobody@example.test' },
    );

    expect(unknownReset.status).toBe(202);
    expect(unknownResend.status).toBe(202);
    expect(harness.emails).toHaveLength(sent);

    const unknown = await harness.post('/auth/login', {
      email: 'nobody@example.test',
      password: TEST_PASSWORD,
    });
    const wrong = await harness.post('/auth/login', {
      email: EMAIL,
      password: 'wrong password value',
    });
    const unknownBody = await unknown.json();
    const wrongBody = await wrong.json();

    delete unknownBody.error.requestId;
    delete wrongBody.error.requestId;

    expect(unknown.status).toBe(401);
    expect(wrong.status).toBe(401);
    expect(unknownBody).toEqual(wrongBody);
    expect(unknownBody.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('ends a session after 24 idle hours and after 7 days in total', async () => {
    await registerVerified(harness);

    const idle = await login(harness);

    harness.advance(SecondsPerEnum.DAY - SecondsPerEnum.MINUTE);
    expect((await harness.get('/me', idle)).status).toBe(200);
    harness.advance(SecondsPerEnum.DAY + 1);

    const expired = await harness.get('/me', idle);

    expect(expired.status).toBe(401);
    expect((await expired.json()).error.code).toBe('UNAUTHENTICATED');
    expect(expired.headers.getSetCookie()[0]).toContain('Max-Age=0');

    const active = await login(harness);

    for (let step = 0; step < 13; step += 1) {
      harness.advance(12 * SecondsPerEnum.HOUR);
      expect((await harness.get('/me', active)).status).toBe(200);
    }

    harness.advance(12 * SecondsPerEnum.HOUR);
    expect((await harness.get('/me', active)).status).toBe(401);
  });

  it('ends every session on logout-all and on a password change', async () => {
    await registerVerified(harness);

    const first = await login(harness);
    const second = await login(harness);

    expect(first).not.toBe(second);
    expect(
      (await harness.post('/auth/logout-all', {}, { cookie: first })).status,
    ).toBe(204);
    expect((await harness.get('/me', second)).status).toBe(401);

    const third = await login(harness);
    const fourth = await login(harness);
    const rejected = await harness.post(
      '/auth/password-change',
      { currentPassword: 'not the password', newPassword: NEW_PASSWORD },
      { cookie: third },
    );

    expect(rejected.status).toBe(422);
    expect((await rejected.json()).error.details).toEqual({
      fields: [{ code: 'INVALID', field: 'currentPassword' }],
    });

    const changed = await harness.post(
      '/auth/password-change',
      { currentPassword: TEST_PASSWORD, newPassword: NEW_PASSWORD },
      { cookie: third },
    );

    expect(changed.status).toBe(204);
    expect((await harness.get('/me', third)).status).toBe(401);
    expect((await harness.get('/me', fourth)).status).toBe(401);
    expect(harness.emails.at(-1)?.subject).toBe(
      'Rent Hub: palavra-passe alterada',
    );
    expect(
      (
        await harness.post('/auth/login', {
          email: EMAIL,
          password: TEST_PASSWORD,
        })
      ).status,
    ).toBe(401);
    await login(harness, EMAIL, NEW_PASSWORD);
  });

  it('resets a password once, within 30 minutes, and ends all sessions', async () => {
    await registerVerified(harness);

    const cookie = await login(harness);

    harness.advance(2 * SecondsPerEnum.MINUTE);
    await harness.post('/auth/password-reset/request', { email: EMAIL });

    const stale = harness.lastToken();

    expect(harness.emails.at(-1)?.text).toContain('/reset-password#token=');
    harness.advance(30 * SecondsPerEnum.MINUTE + 1);
    expect(
      (
        await harness.post('/auth/password-reset/confirm', {
          password: NEW_PASSWORD,
          token: stale,
        })
      ).status,
    ).toBe(400);
    expect((await harness.get('/me', cookie)).status).toBe(200);

    await harness.post('/auth/password-reset/request', { email: EMAIL });

    const token = harness.lastToken();
    const reset = await harness.post('/auth/password-reset/confirm', {
      password: NEW_PASSWORD,
      token,
    });

    expect(reset.status).toBe(204);
    expect(reset.headers.getSetCookie()).toEqual([]);
    expect((await harness.get('/me', cookie)).status).toBe(401);
    expect(
      (
        await harness.post('/auth/password-reset/confirm', {
          password: TEST_PASSWORD,
          token,
        })
      ).status,
    ).toBe(400);
    await login(harness, EMAIL, NEW_PASSWORD);
  });

  it('limits repeated login failures, registrations, and emails', async () => {
    await registerVerified(harness);

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const failed = await harness.post('/auth/login', {
        email: EMAIL,
        password: 'wrong password value',
      });

      expect(failed.status).toBe(401);
    }

    const blocked = await harness.post('/auth/login', {
      email: EMAIL,
      password: TEST_PASSWORD,
    });

    expect(blocked.status).toBe(429);
    expect((await blocked.json()).error.code).toBe('RATE_LIMITED');
    expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThan(0);
    expect(Number(blocked.headers.get('retry-after'))).toBeLessThanOrEqual(
      15 * SecondsPerEnum.MINUTE,
    );

    harness.advance(15 * SecondsPerEnum.MINUTE);
    await login(harness);

    const sent = harness.emails.length;

    await harness.post('/auth/password-reset/request', { email: EMAIL });

    const repeated = await harness.post('/auth/password-reset/request', {
      email: EMAIL,
    });

    expect(repeated.status).toBe(202);
    expect(harness.emails).toHaveLength(sent + 1);

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const response = await harness.post(
        '/auth/register',
        { email: `user${attempt}@example.test`, password: TEST_PASSWORD },
        { clientAddress: '198.51.100.7' },
      );

      expect(response.status).toBe(202);
    }

    const limited = await harness.post(
      '/auth/register',
      { email: 'user9@example.test', password: TEST_PASSWORD },
      { clientAddress: '198.51.100.7' },
    );

    expect(limited.status).toBe(429);
  });

  it('rejects unsafe or malformed requests at the boundary', async () => {
    const credentials = { email: EMAIL, password: TEST_PASSWORD };
    const noOrigin = await harness.post('/auth/register', credentials, {
      origin: null,
    });
    const otherOrigin = await harness.post('/auth/register', credentials, {
      origin: 'https://evil.example',
    });

    expect(noOrigin.status).toBe(403);
    expect(otherOrigin.status).toBe(403);
    expect((await otherOrigin.json()).error.code).toBe('ORIGIN_NOT_ALLOWED');
    expect(harness.emails).toHaveLength(0);

    const form = await harness.post('/auth/register', credentials, {
      contentType: 'application/x-www-form-urlencoded',
    });
    const broken = await harness.post('/auth/register', null, {
      rawBody: '{"email":',
    });
    const list = await harness.post('/auth/register', []);
    const large = await harness.post('/auth/register', null, {
      rawBody: JSON.stringify({ email: EMAIL, password: 'x'.repeat(70_000) }),
    });

    expect(form.status).toBe(415);
    expect(broken.status).toBe(400);
    expect(list.status).toBe(400);
    expect(large.status).toBe(413);

    const invalid = await harness.post('/auth/register', {
      admin: true,
      email: 'not-an-email',
      password: 'short',
    });
    const body = await invalid.json();

    expect(invalid.status).toBe(422);
    expect(body.error.code).toBe('VALIDATION_FAILED');
    expect(body.error.requestId).toBe(invalid.headers.get('x-request-id'));
    expect(body.error.details.fields).toEqual([
      { code: 'UNKNOWN_FIELD', field: 'admin' },
      { code: 'INVALID', field: 'email' },
      { code: 'TOO_SHORT', field: 'password' },
    ]);
    expect(JSON.stringify(body)).not.toContain('short');

    expect((await harness.get('/me')).status).toBe(401);
    expect(
      (await harness.get('/me', '__Host-rent_hub_session=not-a-real-session'))
        .status,
    ).toBe(401);
    expect(
      (await harness.post('/auth/logout', {}, { cookie: 'other=value' }))
        .status,
    ).toBe(401);
    expect((await harness.get('/auth/login')).status).toBe(404);
  });

  it('upgrades a password hash when the configured cost changes', async () => {
    const database = createMemoryDatabase();
    const weaker = createHarness(database, 1000);
    const stronger = createHarness(database, 2000);

    await registerVerified(weaker);

    const before = await database.query({
      sql: 'SELECT password_hash FROM user_credentials',
      values: [],
    });

    await login(stronger);

    const after = await database.query({
      sql: 'SELECT password_hash FROM user_credentials',
      values: [],
    });

    expect(String(before[0].password_hash)).toMatch(/^pbkdf2-sha256\$1000\$/);
    expect(String(after[0].password_hash)).toMatch(/^pbkdf2-sha256\$2000\$/);
    expect(String(after[0].password_hash)).not.toContain(TEST_PASSWORD);
    await login(stronger);
  });

  it('stores only hashes of session and challenge secrets', async () => {
    const database = createMemoryDatabase();
    const local = createHarness(database);

    await local.post('/auth/register', {
      email: EMAIL,
      password: TEST_PASSWORD,
    });

    const token = local.lastToken();
    const challenges = await database.query({
      sql: 'SELECT token_hash FROM auth_challenges',
      values: [],
    });

    expect(challenges).toHaveLength(1);
    expect(challenges[0].token_hash).not.toBe(token);

    await local.post('/auth/email-verification/confirm', { token });

    const cookie = await login(local);
    const sessions = await database.query({
      sql: 'SELECT token_hash FROM sessions',
      values: [],
    });

    expect(sessions).toHaveLength(1);
    expect(cookie).not.toContain(String(sessions[0].token_hash));
  });
});
