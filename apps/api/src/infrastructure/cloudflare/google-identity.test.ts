import { describe, expect, it, vi } from 'vitest';

import { createTestServiceAccount } from '../../testing/index.ts';

import type { Fetcher } from './cloudflare-analytics.ts';
import { createGoogleIdentity } from './google-identity.ts';

const AUDIENCE = 'https://scanner.example.test';

const NOW = new Date('2026-12-14T10:00:00Z');

const account = createTestServiceAccount();

function setup(answer: () => Response = () => Response.json({ id_token: 'an-identity-token' })) {
  const fetcher = vi.fn<Fetcher>(() => Promise.resolve(answer()));

  const clock = { now: vi.fn(() => NOW) };

  return { clock, fetcher, identity: createGoogleIdentity(account, AUDIENCE, fetcher, clock) };
}

describe('the sign-in to Google as a service account', () => {
  it('sends a request signed by the account for one service', async () => {
    const { fetcher, identity } = setup();

    await expect(identity.token()).resolves.toBe('an-identity-token');

    const [url, init] = fetcher.mock.calls[0];

    const form = new URLSearchParams(init.body instanceof URLSearchParams ? init.body : '');

    const issuedAt = NOW.getTime() / 1_000;

    expect(url).toBe('https://oauth2.googleapis.com/token');
    expect(form.get('grant_type')).toBe('urn:ietf:params:oauth:grant-type:jwt-bearer');
    expect(account.verify(form.get('assertion') ?? '')).toEqual({
      aud: 'https://oauth2.googleapis.com/token',
      exp: issuedAt + 3_600,
      iat: issuedAt,
      iss: account.email,
      sub: account.email,
      target_audience: AUDIENCE,
    });
  });

  it('keeps a token for less than the hour it lasts', async () => {
    const { clock, fetcher, identity } = setup();

    await identity.token();
    clock.now.mockReturnValue(new Date('2026-12-14T10:54:59Z'));
    await identity.token();

    expect(fetcher).toHaveBeenCalledOnce();

    clock.now.mockReturnValue(new Date('2026-12-14T10:55:00Z'));
    await identity.token();

    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('asks for a new token after forgetting the old one', async () => {
    const { fetcher, identity } = setup();

    await identity.token();
    identity.forget();
    await identity.token();

    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['a refusal', () => Response.json({ error: 'invalid_grant' }, { status: 400 })],
    ['an answer without a token', () => Response.json({})],
  ])('fails on %s', async (_name, answer) => {
    await expect(setup(answer).identity.token()).rejects.toMatchObject({
      name: 'GoogleSignInError',
    });
  });
});
