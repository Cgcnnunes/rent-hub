import { HttpStatusEnum } from '@rent-hub/contracts';

import { sessionCookieFrom } from './auth-harness.ts';
import type { Harness } from './auth-harness.ts';

const TEST_PASSWORD = 'correct horse battery';

export interface TestUser {
  accountId: string;
  clientAddress: string;
  cookie: string;
  email: string;
  userId: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function text(value: unknown, key: string): string {
  const found = isRecord(value) ? value[key] : undefined;

  if (typeof found !== 'string') throw new Error(`Expected text for ${key}`);

  return found;
}

export async function signIn(
  harness: Harness,
  user: Pick<TestUser, 'clientAddress' | 'email'>,
): Promise<string> {
  const signedIn = await harness.post(
    '/auth/login',
    { email: user.email, password: TEST_PASSWORD },
    { clientAddress: user.clientAddress },
  );

  if (signedIn.status !== HttpStatusEnum.OK)
    throw new Error('Test sign-in failed');

  return sessionCookieFrom(signedIn);
}

export async function createUser(
  harness: Harness,
  email: string,
  clientAddress: string,
): Promise<TestUser> {
  const credentials = { email, password: TEST_PASSWORD };

  await harness.post('/auth/register', credentials, { clientAddress });

  await harness.post(
    '/auth/email-verification/confirm',
    { token: harness.lastToken() },
    { clientAddress },
  );

  const signedIn = await harness.post('/auth/login', credentials, {
    clientAddress,
  });

  if (signedIn.status !== HttpStatusEnum.OK)
    throw new Error('Test sign-in failed');

  const cookie = sessionCookieFrom(signedIn);

  const login: unknown = await signedIn.json();

  const profile: unknown = await (await harness.get('/me', cookie)).json();

  const data = isRecord(profile) ? profile.data : undefined;

  const accounts = isRecord(data) ? data.accounts : undefined;

  if (!Array.isArray(accounts)) throw new Error('Expected an account list');

  return {
    accountId: text(accounts[0], 'id'),
    clientAddress,
    cookie,
    email,
    userId: text(
      isRecord(login) && isRecord(login.data) ? login.data.user : null,
      'id',
    ),
  };
}
