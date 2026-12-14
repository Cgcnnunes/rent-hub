import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { FileStorage } from '../../application/index.ts';
import { storedContent } from '../../testing/index.ts';
import { createLocalFileStorage } from './local-file-storage.ts';

// More than the storage reads at a time, and not a multiple of it.
const LARGE_FILE_BYTES = 200_001;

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

    expect(await storedContent(storage, key)).toBeNull();

    await storage.put(key, new Uint8Array([0, 1, 2]));
    await storage.put(key, new Uint8Array([255, 0, 128]));

    expect(await storedContent(storage, key)).toEqual(new Uint8Array([255, 0, 128]));

    await storage.delete(key);
    await storage.delete(key);

    expect(await storedContent(storage, key)).toBeNull();
  });

  it('reads a large file piece by piece, and releases it when the reader stops early', async () => {
    const key = 'synthetic-account-first/documents/object-2';

    const content = Uint8Array.from({ length: LARGE_FILE_BYTES }, (_value, index) => index % 251);

    await storage.put(key, content);

    expect(await storedContent(storage, key)).toEqual(content);

    const reader = (await storage.open(key))?.getReader();

    const first = await reader?.read();

    expect(first?.value?.byteLength).toBeLessThan(LARGE_FILE_BYTES);

    await reader?.cancel();

    // Windows refuses to delete a file that is still open.
    await storage.delete(key);

    expect(await storedContent(storage, key)).toBeNull();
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
      await expect(storage.put(key, new Uint8Array([1]))).rejects.toThrow('Invalid storage key');
      await expect(storage.open(key)).rejects.toThrow('Invalid storage key');
      await expect(storage.delete(key)).rejects.toThrow('Invalid storage key');
    }

    expect(existsSync(path.join(root, 'outside'))).toBe(false);
    expect(existsSync(path.join(root, 'storage'))).toBe(false);
  });
});
