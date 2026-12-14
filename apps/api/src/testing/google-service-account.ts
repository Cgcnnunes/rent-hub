import { createVerify, generateKeyPairSync } from 'node:crypto';

import { isObject } from '../index.ts';

const KEY_BITS = 2048;

const JWT_SEPARATOR = '.';

export interface TestServiceAccount {
  email: string;
  /** The key file as Google gives it, with a private key made for this run. */
  key: string;
  privateKey: string;

  /** Checks the signature of a signed request, as Google does, and returns what it says. */
  verify(assertion: string): Record<string, unknown>;
}

export function createTestServiceAccount(): TestServiceAccount {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', {
    modulusLength: KEY_BITS,
    privateKeyEncoding: { format: 'pem', type: 'pkcs8' },
    publicKeyEncoding: { format: 'pem', type: 'spki' },
  });

  const email = 'scanner-caller@rent-hub.example';

  return {
    email,
    key: JSON.stringify({ client_email: email, private_key: privateKey }),
    privateKey,

    verify(assertion) {
      const [header, claims, signature] = assertion.split(JWT_SEPARATOR);

      const valid = createVerify('RSA-SHA256')
        .update([header, claims].join(JWT_SEPARATOR))
        .verify(publicKey, signature ?? '', 'base64url');

      const content: unknown = JSON.parse(Buffer.from(claims ?? '', 'base64url').toString());

      if (!valid || !isObject(content)) throw new Error('The signed request is not valid');

      return content;
    },
  };
}
