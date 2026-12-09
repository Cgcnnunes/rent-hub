import type { Secrets } from '../../application/auth/index.ts';

import { toBase64Url } from './encoding.ts';
import { DIGEST } from './digest.ts';

const TOKEN_BYTES = 32;

const HMAC = 'HMAC';

const MINIMUM_KEY_LENGTH = 16;

export function createWebSecrets(identifierKey: string): Secrets {
  if (identifierKey.length < MINIMUM_KEY_LENGTH) {
    throw new Error('The identifier hashing key is too short');
  }

  const encoder = new TextEncoder();

  let key: Promise<CryptoKey> | undefined;

  return {
    createId() {
      return crypto.randomUUID();
    },

    createToken() {
      return toBase64Url(crypto.getRandomValues(new Uint8Array(TOKEN_BYTES)));
    },

    async hashIdentifier(value) {
      key ??= crypto.subtle.importKey(
        'raw',
        encoder.encode(identifierKey),
        { hash: DIGEST, name: HMAC },
        false,
        ['sign'],
      );

      return toBase64Url(
        new Uint8Array(
          await crypto.subtle.sign(HMAC, await key, encoder.encode(value)),
        ),
      );
    },

    async hashToken(token) {
      return toBase64Url(
        new Uint8Array(
          await crypto.subtle.digest(DIGEST, encoder.encode(token)),
        ),
      );
    },
  };
}
