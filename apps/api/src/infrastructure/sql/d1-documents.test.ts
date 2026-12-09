import { Miniflare } from 'miniflare';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { HttpHeaderEnum } from '@rent-hub/contracts';

import type { FileStorage } from '../../application/file-storage.ts';
import { createUser, signIn } from '../../testing/account-helpers.ts';
import {
  TEST_APP_ORIGIN,
  TEST_BASE_URL,
  createHarness,
} from '../../testing/auth-harness.ts';
import { applyMigrationsToD1 } from '../../testing/d1.ts';

import { createD1Database } from './d1-database.ts';
import type { SqlDatabase } from './sql-database.ts';

const RECOVERY_SECONDS = 2_592_000;

const JOURNEY_TIMEOUT = 30_000;
const SETUP_TIMEOUT = 30_000;

interface Json<Data> {
  data: Data;
  error?: { code: string };
}

interface Stored {
  id: string;
  sizeBytes: number;
}

describe('documents in local D1', () => {
  let worker: Miniflare;
  let database: SqlDatabase;

  beforeAll(async () => {
    worker = new Miniflare({
      compatibilityDate: '2026-07-30',
      d1Databases: ['DB'],
      modules: true,
      script: 'export default { fetch() { return new Response("ok") } }',
    });

    const d1 = await worker.getD1Database('DB');

    await applyMigrationsToD1(d1);

    database = createD1Database(d1);
  }, SETUP_TIMEOUT);

  afterAll(async () => {
    await worker?.dispose();
  });

  it(
    'stores, blocks, deletes, restores, and purges a document',
    async () => {
      const stored = new Map<string, Uint8Array>();

      const fileStorage: FileStorage = {
        delete(key) {
          stored.delete(key);

          return Promise.resolve();
        },
        get: (key) => Promise.resolve(stored.get(key) ?? null),
        put(key, content) {
          stored.set(key, content);

          return Promise.resolve();
        },
      };

      const harness = createHarness(database, undefined, {
        fileStorage,
        malwareScanner: { scan: () => Promise.resolve('clean') },
      });

      const owner = await createUser(
        harness,
        'documents@example.test',
        '198.51.100.7',
      );

      const base = `/accounts/${owner.accountId}`;

      async function read<Data>(response: Response): Promise<Data> {
        const json: Json<Data> = await response.json();

        return json.data;
      }

      function send(method: string, suffix: string): Promise<Response> {
        return harness.send(method, `${base}${suffix}`, undefined, {
          cookie: owner.cookie,
        });
      }

      const property = await read<{ id: string }>(
        await harness.post(
          `${base}/properties`,
          {
            address: 'Rua das Flores',
            locality: 'Lisboa',
            name: 'Casa Alfama',
            postalCode: '1100-123',
          },
          { cookie: owner.cookie },
        ),
      );

      const query = new URLSearchParams({
        recordId: property.id,
        recordType: 'property',
      });

      const uploaded = await harness.handler(
        new Request(`${TEST_BASE_URL}${base}/documents?${query.toString()}`, {
          body: new TextEncoder().encode('%PDF-1.7\nrecibo'),
          headers: {
            'content-type': 'application/pdf',
            cookie: owner.cookie,
            [HttpHeaderEnum.DOCUMENT_NAME]: encodeURIComponent('Recibo.pdf'),
            origin: TEST_APP_ORIGIN,
          },
          method: 'POST',
        }),
      );

      expect(uploaded.status).toBe(201);

      const document = await read<Stored>(uploaded);

      const listed = await read<Stored[]>(
        await harness.get(
          `${base}/documents?${query.toString()}`,
          owner.cookie,
        ),
      );

      expect(listed.map((entry) => entry.id)).toEqual([document.id]);

      expect(
        await read(await harness.get(`${base}/documents/status`, owner.cookie)),
      ).toEqual({
        documentCount: 1,
        uploadsAvailable: true,
        usedBytes: document.sizeBytes,
      });

      const blocked = await send('DELETE', `/properties/${property.id}`);

      const failure: Json<null> = await blocked.json();

      expect(blocked.status).toBe(409);
      expect(failure.error?.code).toBe('DOCUMENTS_ATTACHED');

      expect((await send('DELETE', `/documents/${document.id}`)).status).toBe(
        204,
      );

      const restored = await send(
        'POST',
        `/deleted-items/document/${document.id}/restore`,
      );

      expect(restored.status).toBe(204);

      expect((await send('DELETE', `/documents/${document.id}`)).status).toBe(
        204,
      );
      expect((await send('DELETE', `/properties/${property.id}`)).status).toBe(
        204,
      );

      harness.advance(RECOVERY_SECONDS);

      expect(await harness.purgeExpired()).toMatchObject({
        failed: 0,
        purged: 2,
      });

      expect(stored.size).toBe(0);

      const cookie = await signIn(harness, owner);

      expect(
        await read(await harness.get(`${base}/documents/status`, cookie)),
      ).toMatchObject({ documentCount: 0, usedBytes: 0 });
    },
    JOURNEY_TIMEOUT,
  );
});
