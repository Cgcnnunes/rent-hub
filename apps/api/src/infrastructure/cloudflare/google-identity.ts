import { HttpMethodEnum, MillisecondsPerEnum, SecondsPerEnum } from '@rent-hub/contracts';

import type { Clock } from '../../application/auth/index.ts';
import { isObject } from '../../index.ts';
import { toBase64Url } from '../crypto/index.ts';

import type { Fetcher } from './cloudflare-analytics.ts';

/** The two values of a Google service account key that signing in needs. */
export interface GoogleServiceAccount {
  email: string;
  /** The private key as Google gives it: PKCS #8 in PEM text. */
  privateKey: string;
}

/** Gives the token that a private Cloud Run service asks of its callers. */
export interface GoogleIdentity {
  /** Forgets the token, so that the next call asks for a new one. */
  forget(): void;

  token(): Promise<string>;
}

// Also the audience of the signed request.
const TOKEN_URL = 'https://oauth2.googleapis.com/token';

const GRANT_TYPE = 'urn:ietf:params:oauth:grant-type:jwt-bearer';

const FormFieldEnum = {
  ASSERTION: 'assertion',
  GRANT_TYPE: 'grant_type',
} as const;

const KEY_FORMAT = 'pkcs8';

const SIGNATURE = { hash: 'SHA-256', name: 'RSASSA-PKCS1-v1_5' } as const;

const JWT_HEADER = { alg: 'RS256', typ: 'JWT' } as const;

const JWT_SEPARATOR = '.';

const PEM_DECORATION = /-----[A-Z ]+-----|\s/g;

const TOKEN_TIMEOUT_SECONDS = 10;

const TOKEN_TIMEOUT = TOKEN_TIMEOUT_SECONDS * MillisecondsPerEnum.SECOND;

// Google's tokens last an hour; a little less leaves time for the call that uses one.
const TOKEN_LIFETIME_MINUTES = 55;

const TOKEN_LIFETIME = TOKEN_LIFETIME_MINUTES * MillisecondsPerEnum.MINUTE;

const GOOGLE_SIGN_IN_ERROR = 'GoogleSignInError';

const GOOGLE_SIGN_IN_MESSAGE = 'Google did not give an identity token';

function encodeJson(value: object): string {
  return toBase64Url(new TextEncoder().encode(JSON.stringify(value)));
}

function keyBytes(pem: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(pem.replace(PEM_DECORATION, '')), (character) =>
    character.charCodeAt(0),
  );
}

async function signedRequest(
  { email, privateKey }: GoogleServiceAccount,
  audience: string,
  now: Date,
): Promise<string> {
  const issuedAt = Math.floor(now.getTime() / MillisecondsPerEnum.SECOND);

  const content = [
    encodeJson(JWT_HEADER),
    encodeJson({
      aud: TOKEN_URL,
      exp: issuedAt + SecondsPerEnum.HOUR,
      iat: issuedAt,
      iss: email,
      sub: email,
      target_audience: audience,
    }),
  ].join(JWT_SEPARATOR);

  const key = await crypto.subtle.importKey(KEY_FORMAT, keyBytes(privateKey), SIGNATURE, false, [
    'sign',
  ]);

  const signature = await crypto.subtle.sign(SIGNATURE, key, new TextEncoder().encode(content));

  return [content, toBase64Url(new Uint8Array(signature))].join(JWT_SEPARATOR);
}

/**
 * Signs in to Google as a service account, for one service only: the token is refused by any other.
 * Only a finished token is kept, never a pending request, which Workers do not let another request
 * wait for.
 */
export function createGoogleIdentity(
  account: GoogleServiceAccount,
  audience: string,
  fetcher: Fetcher,
  clock: Clock,
): GoogleIdentity {
  let known: { expiresAt: number; token: string } | null = null;

  return {
    forget() {
      known = null;
    },

    async token() {
      const now = clock.now();

      if (known !== null && now.getTime() < known.expiresAt) return known.token;

      const response = await fetcher(TOKEN_URL, {
        body: new URLSearchParams({
          [FormFieldEnum.ASSERTION]: await signedRequest(account, audience, now),
          [FormFieldEnum.GRANT_TYPE]: GRANT_TYPE,
        }),
        method: HttpMethodEnum.POST,
        signal: AbortSignal.timeout(TOKEN_TIMEOUT),
      });

      const body: unknown = response.ok ? await response.json() : null;

      if (!isObject(body) || typeof body.id_token !== 'string') {
        const failure = new Error(GOOGLE_SIGN_IN_MESSAGE);

        failure.name = GOOGLE_SIGN_IN_ERROR;

        throw failure;
      }

      known = { expiresAt: now.getTime() + TOKEN_LIFETIME, token: body.id_token };

      return known.token;
    },
  };
}
