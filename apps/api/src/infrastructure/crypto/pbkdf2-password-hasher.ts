import type { PasswordHasher } from '../../application/auth/index.ts';

import { fromBase64Url, toBase64Url } from './encoding.ts';
import { DIGEST } from './digest.ts';

const ALGORITHM = 'PBKDF2';

const FORMAT_NAME = 'pbkdf2-sha256';

const FIELD_SEPARATOR = '$';

const FIELD_COUNT = 4;

const SALT_BYTES = 16;

const HASH_BITS = 256;

const DECIMAL_PATTERN = /^[1-9]\d*$/;

export const RECOMMENDED_PBKDF2_ITERATIONS = 600_000;

export const MAXIMUM_PBKDF2_ITERATIONS = 2_000_000;

interface ParsedHash {
  hash: Uint8Array<ArrayBuffer>;
  iterations: number;
  salt: Uint8Array<ArrayBuffer>;
}

function parse(stored: string): ParsedHash | null {
  const fields = stored.split(FIELD_SEPARATOR);

  if (fields.length !== FIELD_COUNT || fields[0] !== FORMAT_NAME) return null;

  const [, iterationText, saltText, hashText] = fields;

  if (!DECIMAL_PATTERN.test(iterationText)) return null;

  const iterations = Number(iterationText);

  const salt = fromBase64Url(saltText);

  const hash = fromBase64Url(hashText);

  if (iterations > MAXIMUM_PBKDF2_ITERATIONS || !salt || !hash) return null;

  return { hash, iterations, salt };
}

async function derive(
  password: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    ALGORITHM,
    false,
    ['deriveBits'],
  );

  return new Uint8Array(
    await crypto.subtle.deriveBits(
      { hash: DIGEST, iterations, name: ALGORITHM, salt },
      key,
      HASH_BITS,
    ),
  );
}

function equal(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;

  let difference = 0;

  for (let index = 0; index < left.length; index += 1) {
    difference |= left[index] ^ right[index];
  }

  return difference === 0;
}

export function createPbkdf2PasswordHasher(iterations: number): PasswordHasher {
  if (
    !Number.isInteger(iterations) ||
    iterations < 1 ||
    iterations > MAXIMUM_PBKDF2_ITERATIONS
  ) {
    throw new Error('Invalid PBKDF2 iteration count');
  }

  return {
    async hash(password) {
      const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));

      const hash = await derive(password, salt, iterations);

      return [
        FORMAT_NAME,
        String(iterations),
        toBase64Url(salt),
        toBase64Url(hash),
      ].join(FIELD_SEPARATOR);
    },

    needsRehash(stored) {
      return parse(stored)?.iterations !== iterations;
    },

    async verify(password, stored) {
      const parsed = parse(stored);

      if (!parsed) return false;

      return equal(
        await derive(password, parsed.salt, parsed.iterations),
        parsed.hash,
      );
    },
  };
}
