import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

import type { FileStorage } from '../../application/file-storage.ts';

const keyPattern = /^[a-z0-9][a-z0-9_-]*(?:\/[a-z0-9][a-z0-9_-]*)*$/;

export function createLocalFileStorage(directory: string): FileStorage {
  const resolve = (key: string): string => {
    if (key.length > 200 || !keyPattern.test(key)) {
      throw new Error('Invalid storage key');
    }

    return path.join(directory, ...key.split('/'));
  };

  return {
    async delete(key) {
      await rm(resolve(key), { force: true });
    },

    async get(key) {
      try {
        return new Uint8Array(await readFile(resolve(key)));
      } catch (error) {
        if (
          error instanceof Error &&
          'code' in error &&
          error.code === 'ENOENT'
        ) {
          return null;
        }

        throw error;
      }
    },

    async put(key, content) {
      const target = resolve(key);

      await mkdir(path.dirname(target), { mode: 0o700, recursive: true });
      await writeFile(target, content, { mode: 0o600 });
    },
  };
}
