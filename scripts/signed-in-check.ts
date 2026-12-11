import { HttpStatusEnum } from '@rent-hub/contracts';

import { isObject } from './github-api.ts';

/*
 * Signs in to a deployed environment through the website's address with a synthetic account,
 * reads the signed-in profile, and signs out, as a browser would. It changes no record: signing
 * in adds a session row and signing out removes it again.
 */

// The GitHub environment secrets that hold the synthetic account's address and password.
export const CHECK_EMAIL_VARIABLE = 'DEPLOYMENT_CHECK_EMAIL';

export const CHECK_PASSWORD_VARIABLE = 'DEPLOYMENT_CHECK_PASSWORD';

const LOGIN_PATH = '/api/v1/auth/login';

const PROFILE_PATH = '/api/v1/me';

const LOGOUT_PATH = '/api/v1/auth/logout';

const JSON_TYPE = 'application/json';

const COOKIE_SEPARATOR = ';';

const CHECK_NAME = 'Signed-in check';

export interface Credentials {
  email: string;
  password: string;
}

export type Requester = (url: string, init?: RequestInit) => Promise<Response>;

/** The synthetic account from the environment, or null when either secret is missing. */
export function credentialsFrom(
  variables: Readonly<Record<string, string | undefined>>,
): Credentials | null {
  const email = variables[CHECK_EMAIL_VARIABLE];

  const password = variables[CHECK_PASSWORD_VARIABLE];

  return email && password ? { email, password } : null;
}

function profileEmail(body: unknown): unknown {
  return isObject(body) && isObject(body.data) ? body.data.email : undefined;
}

async function signedIn(
  webUrl: string,
  credentials: Credentials,
  request: Requester,
): Promise<string[]> {
  const headers = { 'content-type': JSON_TYPE, origin: webUrl };

  const login = await request(`${webUrl}${LOGIN_PATH}`, {
    body: JSON.stringify(credentials),
    headers,
    method: 'POST',
  });

  if (login.status !== HttpStatusEnum.OK) {
    return [`${CHECK_NAME}: signing in answered ${login.status}.`];
  }

  const [cookie] = (login.headers.getSetCookie()[0] ?? '').split(
    COOKIE_SEPARATOR,
  );

  if (!cookie) return [`${CHECK_NAME}: signing in set no session cookie.`];

  const problems: string[] = [];

  const profile = await request(`${webUrl}${PROFILE_PATH}`, {
    headers: { cookie },
  });

  if (profile.status !== HttpStatusEnum.OK) {
    problems.push(`${CHECK_NAME}: the profile answered ${profile.status}.`);
  } else if (profileEmail(await profile.json()) !== credentials.email) {
    problems.push(`${CHECK_NAME}: the profile is not the signed-in account.`);
  }

  const logout = await request(`${webUrl}${LOGOUT_PATH}`, {
    body: '{}',
    headers: { ...headers, cookie },
    method: 'POST',
  });

  if (logout.status !== HttpStatusEnum.NO_CONTENT) {
    problems.push(`${CHECK_NAME}: signing out answered ${logout.status}.`);
  }

  return problems;
}

/** Signs in, reads the profile, and signs out; returns the problems found. */
export async function signedInProblems(
  webUrl: string,
  credentials: Credentials | null,
  request: Requester,
): Promise<string[]> {
  if (!credentials) {
    return [
      `${CHECK_NAME}: set ${CHECK_EMAIL_VARIABLE} and ${CHECK_PASSWORD_VARIABLE} for this environment.`,
    ];
  }

  try {
    return await signedIn(webUrl, credentials, request);
  } catch {
    return [`${CHECK_NAME}: no answer from ${webUrl}.`];
  }
}
