import { Miniflare } from 'miniflare';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { FileStorage } from '../../application/index.ts';
import { storedContent } from '../../testing/index.ts';

import { createR2FileStorage } from './r2-file-storage.ts';
import type { R2BucketLike } from './r2-file-storage.ts';

const BUCKET = 'FILES';

const KEY = 'accounts/account-1/documents/document-1';

const START_TIMEOUT = 30_000;

describe('R2 file storage in a local bucket', () => {
  let runtime: Miniflare;

  let storage: FileStorage;

  beforeAll(async () => {
    runtime = new Miniflare({
      compatibilityDate: '2026-07-30',
      modules: true,
      r2Buckets: [BUCKET],
      script: 'export default { fetch() { return new Response("ok") } }',
    });

    const bindings = await runtime.getBindings<Record<typeof BUCKET, R2BucketLike>>();

    storage = createR2FileStorage(bindings[BUCKET]);
  }, START_TIMEOUT);

  afterAll(async () => {
    await runtime?.dispose();
  });

  it('returns exactly the bytes it was given', async () => {
    const content = Uint8Array.from({ length: 1_000 }, (_value, index) => index % 256);

    await storage.put(KEY, content);

    expect(await storedContent(storage, KEY)).toEqual(content);
  });

  it('stores only the part of a buffer it was given', async () => {
    const whole = new TextEncoder().encode('before|file|after');

    await storage.put(KEY, whole.subarray(7, 11));

    expect(new TextDecoder().decode((await storedContent(storage, KEY)) ?? undefined)).toBe('file');
  });

  it('answers null for a missing file, and deletes one twice without failing', async () => {
    await storage.put(KEY, new Uint8Array([1]));
    await storage.delete(KEY);
    await storage.delete(KEY);

    expect(await storedContent(storage, KEY)).toBeNull();
  });
});
