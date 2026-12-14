import type { FileStorage } from '../application/index.ts';

// File storage kept in memory, so tests can read the stored files and make deletes fail.
export interface MemoryFileStorage extends FileStorage {
  failDeletes: boolean;
  readonly files: Map<string, Uint8Array>;
}

function streamOfBytes(content: Uint8Array): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      controller.enqueue(content);

      controller.close();
    },
  });
}

/** Everything a file storage holds under a key, or null when there is no such file. */
export async function storedContent(storage: FileStorage, key: string): Promise<Uint8Array | null> {
  const stream = await storage.open(key);

  return stream === null ? null : new Uint8Array(await new Response(stream).arrayBuffer());
}

export function createMemoryFileStorage(): MemoryFileStorage {
  const storage: MemoryFileStorage = {
    delete(key) {
      if (storage.failDeletes) {
        return Promise.reject(new Error('storage down'));
      }

      storage.files.delete(key);

      return Promise.resolve();
    },
    failDeletes: false,
    files: new Map(),
    open(key) {
      const content = storage.files.get(key);

      return Promise.resolve(content === undefined ? null : streamOfBytes(content));
    },
    put(key, content) {
      storage.files.set(key, content);

      return Promise.resolve();
    },
  };

  return storage;
}
