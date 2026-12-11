import assert from 'node:assert/strict';
import { test } from 'node:test';

import { credentialsFrom, signedInProblems } from './signed-in-check.ts';
import type { Requester } from './signed-in-check.ts';

const WEB = 'https://web.example';

const ACCOUNT = { email: 'check@example.test', password: 'a long password' };

const SESSION = 'rent_hub_session=abc';

interface Sent {
  cookie: string | null;
  method: string;
  origin: string | null;
  path: string;
}

// A website whose API accepts only ACCOUNT, with the answers given replacing the normal ones.
function website(
  sent: Sent[],
  overrides: Record<string, () => Response> = {},
): Requester {
  return (url, init = {}) => {
    const path = new URL(url).pathname;
    const headers = new Headers(init.headers);

    sent.push({
      cookie: headers.get('cookie'),
      method: init.method ?? 'GET',
      origin: headers.get('origin'),
      path,
    });

    const override = overrides[path];

    if (override) return Promise.resolve(override());

    if (path === '/api/v1/auth/login') {
      return Promise.resolve(
        new Response('{}', {
          headers: { 'set-cookie': `${SESSION}; HttpOnly; Secure` },
        }),
      );
    }

    if (path === '/api/v1/me') {
      return Promise.resolve(Response.json({ data: { email: ACCOUNT.email } }));
    }

    return Promise.resolve(new Response(null, { status: 204 }));
  };
}

test('signs in, reads the profile, and signs out with the session', async () => {
  const sent: Sent[] = [];

  assert.deepEqual(await signedInProblems(WEB, ACCOUNT, website(sent)), []);

  assert.deepEqual(sent, [
    { cookie: null, method: 'POST', origin: WEB, path: '/api/v1/auth/login' },
    { cookie: SESSION, method: 'GET', origin: null, path: '/api/v1/me' },
    {
      cookie: SESSION,
      method: 'POST',
      origin: WEB,
      path: '/api/v1/auth/logout',
    },
  ]);
});

test('asks for the secrets when they are missing', async () => {
  assert.equal(credentialsFrom({ DEPLOYMENT_CHECK_EMAIL: 'a@b.c' }), null);

  assert.deepEqual(await signedInProblems(WEB, null, website([])), [
    'Signed-in check: set DEPLOYMENT_CHECK_EMAIL and DEPLOYMENT_CHECK_PASSWORD for this environment.',
  ]);
});

test('reports a refused sign-in without going further', async () => {
  const sent: Sent[] = [];

  const problems = await signedInProblems(
    WEB,
    ACCOUNT,
    website(sent, {
      '/api/v1/auth/login': () => new Response('{}', { status: 401 }),
    }),
  );

  assert.deepEqual(problems, ['Signed-in check: signing in answered 401.']);

  assert.equal(sent.length, 1);
});

test('reports another profile and a failed sign-out', async () => {
  const problems = await signedInProblems(
    WEB,
    ACCOUNT,
    website([], {
      '/api/v1/auth/logout': () => new Response(null, { status: 500 }),
      '/api/v1/me': () => Response.json({ data: { email: 'x@example.test' } }),
    }),
  );

  assert.deepEqual(problems, [
    'Signed-in check: the profile is not the signed-in account.',
    'Signed-in check: signing out answered 500.',
  ]);
});

test('reports a website that does not answer', async () => {
  assert.deepEqual(
    await signedInProblems(WEB, ACCOUNT, () =>
      Promise.reject(new Error('offline')),
    ),
    [`Signed-in check: no answer from ${WEB}.`],
  );
});
