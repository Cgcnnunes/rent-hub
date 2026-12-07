import { describe, expect, it } from 'vitest';

import { createPbkdf2PasswordHasher } from './pbkdf2-password-hasher.ts';

describe('PBKDF2 password hasher', () => {
  const hasher = createPbkdf2PasswordHasher(1000);

  it('verifies the right password only and salts every hash', async () => {
    const first = await hasher.hash('correct horse battery');
    const second = await hasher.hash('correct horse battery');

    expect(first).toMatch(/^pbkdf2-sha256\$1000\$[\w-]{22}\$[\w-]{43}$/);
    expect(first).not.toBe(second);
    expect(await hasher.verify('correct horse battery', first)).toBe(true);
    expect(await hasher.verify('correct horse batterx', first)).toBe(false);
  });

  it('rejects malformed or unreasonable stored values', async () => {
    for (const stored of [
      '',
      'plain-text',
      'pbkdf2-sha256$0$AAAA$AAAA',
      'pbkdf2-sha256$99999999999$AAAA$AAAA',
      'pbkdf2-sha256$1000$**$AAAA',
      'bcrypt$1000$AAAA$AAAA',
    ]) {
      expect(await hasher.verify('correct horse battery', stored)).toBe(false);
    }
  });

  it('reports hashes made with another cost and rejects invalid costs', async () => {
    const stored = await createPbkdf2PasswordHasher(500).hash('a password');

    expect(hasher.needsRehash(stored)).toBe(true);
    expect(hasher.needsRehash(await hasher.hash('a password'))).toBe(false);
    expect(() => createPbkdf2PasswordHasher(0)).toThrow();
    expect(() => createPbkdf2PasswordHasher(1.5)).toThrow();
  });
});
