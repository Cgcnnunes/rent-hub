import type { FileStorage } from '../../application/index.ts';

/** The part of Cloudflare's R2 bucket binding that file storage uses. */
export interface R2BucketLike {
  delete(key: string): Promise<void>;

  get(key: string): Promise<{ body: ReadableStream<Uint8Array> } | null>;

  put(key: string, content: Uint8Array): Promise<unknown>;
}

/** Keeps files in a private R2 bucket, which only the Worker it is bound to can read. */
export function createR2FileStorage(bucket: R2BucketLike): FileStorage {
  return {
    delete: (key) => bucket.delete(key),

    async open(key) {
      const object = await bucket.get(key);

      return object === null ? null : object.body;
    },

    async put(key, content) {
      await bucket.put(key, content);
    },
  };
}
