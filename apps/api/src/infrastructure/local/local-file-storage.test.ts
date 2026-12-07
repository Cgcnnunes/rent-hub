import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { FileStorage } from '../../application/file-storage.ts';
import { createLocalFileStorage } from './local-file-storage.ts';

describe('local private file storage', () => {
  let root: string;
  let storage: FileStorage;

  beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), 'rent-hub-storage-'));
    storage = createLocalFileStorage(path.join(root, 'storage'));
  });

  afterEach(() => {
    rmSync(root, { force: true, recursive: true });
  });

  it('stores, replaces, reads and deletes binary content by key', async () => {
    const key = 'synthetic-account-first/documents/object-1';

    expect(await storage.get(key)).toBeNull();

    await storage.put(key, new Uint8Array([0, 1, 2]));
    await storage.put(key, new Uint8Array([255, 0, 128]));

    expect(await storage.get(key)).toEqual(new Uint8Array([255, 0, 128]));

    await storage.delete(key);
    await storage.delete(key);

    expect(await storage.get(key)).toBeNull();
  });

  it('rejects keys that could leave the storage directory', async () => {
    for (const key of [
      '',
      '../outside',
      'account/../../outside',
      '/absolute',
      'C:/absolute',
      'account\\object',
      'account//object',
      'account/.hidden',
      'account/object.pdf',
      'Account/object',
      `a${'b'.repeat(200)}`,
    ]) {
      await expect(storage.put(key, new Uint8Array([1]))).rejects.toThrow(
        'Invalid storage key',
      );
      await expect(storage.get(key)).rejects.toThrow('Invalid storage key');
      await expect(storage.delete(key)).rejects.toThrow('Invalid storage key');
    }

    expect(existsSync(path.join(root, 'outside'))).toBe(false);
    expect(existsSync(path.join(root, 'storage'))).toBe(false);
  });
});
