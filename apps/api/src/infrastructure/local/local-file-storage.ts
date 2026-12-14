import { mkdir, open, rm, writeFile } from 'node:fs/promises';
import type { FileHandle } from 'node:fs/promises';
import path from 'node:path';

import type { FileStorage } from '../../application/index.ts';
import { PRIVATE_DIRECTORY_MODE, PRIVATE_FILE_MODE } from './file-modes.ts';

const INVALID_KEY_MESSAGE = 'Invalid storage key';

const KEY_PATTERN = /^[a-z0-9][a-z0-9_-]*(?:\/[a-z0-9][a-z0-9_-]*)*$/;

const KEY_SEPARATOR = '/';

const MAXIMUM_KEY_LENGTH = 200;

const MISSING_FILE_CODE = 'ENOENT';

const READ_ONLY = 'r';

// How much of a file is read at a time.
const CHUNK_BYTES = 65_536;

/** Reads the file as it is asked for, and closes it at its end or when the reader stops. */
function streamOf(file: FileHandle): ReadableStream<Uint8Array> {
  return new ReadableStream({
    cancel: () => file.close(),

    async pull(controller) {
      const { buffer, bytesRead } = await file.read(new Uint8Array(CHUNK_BYTES), 0, CHUNK_BYTES);

      if (bytesRead === 0) {
        await file.close();

        controller.close();

        return;
      }

      controller.enqueue(buffer.subarray(0, bytesRead));
    },
  });
}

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

    async open(key) {
      const target = resolve(key);

      try {
        return streamOf(await open(target, READ_ONLY));
      } catch (error) {
        if (error instanceof Error && 'code' in error && error.code === MISSING_FILE_CODE) {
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
