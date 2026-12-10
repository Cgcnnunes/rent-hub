import type { FileStorage } from '../application/index.ts';

// File storage kept in memory, so tests can read the stored files and make deletes fail.
export interface MemoryFileStorage extends FileStorage {
  failDeletes: boolean;
  readonly files: Map<string, Uint8Array>;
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
    get: (key) => Promise.resolve(storage.files.get(key) ?? null),
    put(key, content) {
      storage.files.set(key, content);

      return Promise.resolve();
    },
  };

  return storage;
}
