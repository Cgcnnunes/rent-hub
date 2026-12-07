import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

import type { FileStorage } from '../../application/file-storage.ts';
import { PRIVATE_DIRECTORY_MODE, PRIVATE_FILE_MODE } from './file-modes.ts';

const INVALID_KEY_MESSAGE = 'Invalid storage key';

const KEY_PATTERN = /^[a-z0-9][a-z0-9_-]*(?:\/[a-z0-9][a-z0-9_-]*)*$/;

const KEY_SEPARATOR = '/';

const MAXIMUM_KEY_LENGTH = 200;

const MISSING_FILE_CODE = 'ENOENT';

export function createLocalFileStorage(directory: string): FileStorage {
  const resolve = (key: string): string => {
    if (key.length > MAXIMUM_KEY_LENGTH || !KEY_PATTERN.test(key)) {
      throw new Error(INVALID_KEY_MESSAGE);
    }

    return path.join(directory, ...key.split(KEY_SEPARATOR));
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
          error.code === MISSING_FILE_CODE
        ) {
          return null;
        }

        throw error;
      }
    },

    async put(key, content) {
      const target = resolve(key);

      await mkdir(path.dirname(target), {
        mode: PRIVATE_DIRECTORY_MODE,
        recursive: true,
      });

      await writeFile(target, content, { mode: PRIVATE_FILE_MODE });
    },
  };
}
