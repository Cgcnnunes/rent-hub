import { Miniflare } from 'miniflare';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createUser, signIn } from '../../testing/account-helpers.ts';
import { createHarness } from '../../testing/auth-harness.ts';
import { applyMigrationsToD1 } from '../../testing/d1.ts';

import { createD1Database } from './d1-database.ts';
import type { SqlDatabase } from './sql-database.ts';

const RECOVERY_SECONDS = 2_592_000;

const JOURNEY_TIMEOUT = 30_000;
const SETUP_TIMEOUT = 30_000;

const REQUEST = {
  estimatedAmount: 15_000,
  reportedDate: '2026-03-10',
  title: 'Fuga na cozinha',
};

const EXPENSE = {
  amount: 12_000,
  category: 'maintenance',
  description: 'Canalizador',
  expenseDate: '2026-03-12',
};

interface Json<Data> {
  data: Data;
  error?: { code: string };
}

interface Stored {
  actualAmount?: number;
  completedDate?: string | null;
  id: string;
  status?: string;
}

describe('maintenance in local D1', () => {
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
    'records, completes, links a cost, blocks the property, restores, and purges',
    async () => {
      const harness = createHarness(database);

      const owner = await createUser(
        harness,
        'd1-maintenance@example.com',
        '203.0.113.41',
      );

      const account = `/accounts/${owner.accountId}`;

      const send = async <Data>(
        method: string,
        suffix: string,
        body?: unknown,
      ): Promise<Json<Data>> => {
        const response = await harness.send(
          method,
          `${account}${suffix}`,
          body,
          {
            cookie: owner.cookie,
          },
        );

        return response.status === 204
          ? { data: null as Data }
          : response.json();
      };

      const property = await send<Stored>('POST', '/properties', {
        address: 'Rua das Flores',
        locality: 'Lisboa',
        name: 'Casa Alfama',
        postalCode: '1100-123',
      });

      const propertyPath = `/properties/${property.data.id}`;

      const request = await send<Stored>(
        'POST',
        `${propertyPath}/maintenance`,
        REQUEST,
      );

      const recordPath = `/maintenance/${request.data.id}`;

      expect(request.data.status).toBe('open');

      const completed = await send<Stored>('PATCH', recordPath, {
        completedDate: '2026-03-12',
        status: 'completed',
      });

      expect(completed.data).toMatchObject({
        completedDate: '2026-03-12',
        status: 'completed',
      });

      const refused = await send<Stored>('PATCH', recordPath, {
        status: 'in_progress',
      });

      expect(refused.error?.code).toBe('INVALID_STATUS_CHANGE');

      const expense = await send<Stored>(
        'POST',
        `${propertyPath}/expenses`,
        EXPENSE,
      );

      const linked = await send<Stored>(
        'PUT',
        `${recordPath}/expenses/${expense.data.id}`,
      );

      expect(linked.data.actualAmount).toBe(EXPENSE.amount);

      const listed = await send<Stored[]>(
        'GET',
        '/maintenance?status=completed',
      );

      expect(listed.data).toMatchObject([
        { actualAmount: EXPENSE.amount, id: request.data.id },
      ]);

      await send('DELETE', `/expenses/${expense.data.id}`);

      const blocked = await send<Stored>('DELETE', propertyPath);

      expect(blocked.error?.code).toBe('RETAINED_HISTORY');

      await send('DELETE', recordPath);

      const restored = await harness.send(
        'POST',
        `${account}/deleted-items/maintenance/${request.data.id}/restore`,
        undefined,
        { cookie: owner.cookie },
      );

      expect(restored.status).toBe(204);

      await send('DELETE', recordPath);

      harness.advance(RECOVERY_SECONDS + 1);
      owner.cookie = await signIn(harness, owner);

      // The record and its expense are purged; the link goes with them.
      expect(await harness.purgeExpired()).toMatchObject({
        failed: 0,
        purged: 2,
      });

      expect(
        await database.query({
          sql: 'SELECT expense_id FROM maintenance_expenses',
          values: [],
        }),
      ).toEqual([]);

      const left = await send<Stored[]>('GET', '/maintenance');

      expect(left.data).toEqual([]);
    },
    JOURNEY_TIMEOUT,
  );
});
