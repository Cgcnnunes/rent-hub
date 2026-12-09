import { Miniflare } from 'miniflare';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createUser, signIn } from '../../testing/account-helpers.ts';
import { createHarness } from '../../testing/auth-harness.ts';
import { applyMigrationsToD1 } from '../../testing/d1.ts';
import {
  EXPENSE_REQUEST_KEY,
  LOCAL_D1_TIMEOUT,
  RECOVERY_SECONDS,
} from '../../testing/fixtures.ts';

import { createD1Database } from './d1-database.ts';
import type { SqlDatabase } from './sql-database.ts';

const EXPENSE = {
  amount: 4_500,
  category: 'condominium',
  description: 'Quota de março',
  expenseDate: '2026-03-05',
};

interface Json<Data> {
  data: Data;
  error?: { code: string };
  totals?: { amount: number; count: number };
}

interface Stored {
  id: string;
}

describe('expenses in local D1', () => {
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
  }, LOCAL_D1_TIMEOUT);

  afterAll(async () => {
    await worker?.dispose();
  });

  it(
    'records once per key, filters, blocks the property, restores, and purges',
    async () => {
      const harness = createHarness(database);

      const owner = await createUser(
        harness,
        'd1-expenses@example.com',
        '203.0.113.40',
      );

      const account = `/accounts/${owner.accountId}`;

      const send = (
        method: string,
        suffix: string,
        body?: unknown,
        idempotencyKey?: string,
      ): Promise<Response> =>
        harness.send(method, `${account}${suffix}`, body, {
          cookie: owner.cookie,
          idempotencyKey,
        });

      const property: Json<Stored> = await (
        await send('POST', '/properties', {
          address: 'Rua das Flores',
          locality: 'Lisboa',
          name: 'Casa Alfama',
          postalCode: '1100-123',
        })
      ).json();

      const expensesPath = `/properties/${property.data.id}/expenses`;

      const first: Json<Stored> = await (
        await send('POST', expensesPath, EXPENSE, EXPENSE_REQUEST_KEY)
      ).json();

      const again: Json<Stored> = await (
        await send('POST', expensesPath, EXPENSE, EXPENSE_REQUEST_KEY)
      ).json();

      expect(again.data.id).toBe(first.data.id);

      const reused: Json<Stored> = await (
        await send(
          'POST',
          expensesPath,
          { ...EXPENSE, amount: 1 },
          EXPENSE_REQUEST_KEY,
        )
      ).json();

      expect(reused.error?.code).toBe('IDEMPOTENCY_KEY_REUSED');

      await send('POST', expensesPath, {
        ...EXPENSE,
        amount: 12_000,
        category: 'taxes',
        expenseDate: '2026-04-30',
      });

      const march: Json<Stored[]> = await (
        await harness.get(
          `${account}/expenses?from=2026-03-01&to=2026-03-31&category=condominium`,
          owner.cookie,
        )
      ).json();

      expect(march.data.map((expense) => expense.id)).toEqual([first.data.id]);
      expect(march.totals).toMatchObject({ amount: 4_500, count: 1 });

      const blocked: Json<Stored> = await (
        await send('DELETE', `/properties/${property.data.id}`)
      ).json();

      expect(blocked.error?.code).toBe('RETAINED_HISTORY');

      const expensePath = `/expenses/${first.data.id}`;

      expect((await send('DELETE', expensePath)).status).toBe(204);

      const restored = await send(
        'POST',
        `/deleted-items/expense/${first.data.id}/restore`,
      );

      expect(restored.status).toBe(204);
      expect((await send('DELETE', expensePath)).status).toBe(204);

      harness.advance(RECOVERY_SECONDS + 1);
      owner.cookie = await signIn(harness, owner);

      expect(await harness.purgeExpired()).toMatchObject({
        failed: 0,
        purged: 1,
      });

      const left: Json<Stored[]> = await (
        await harness.get(`${account}/expenses`, owner.cookie)
      ).json();

      expect(left.totals).toMatchObject({ amount: 12_000, count: 1 });
    },
    LOCAL_D1_TIMEOUT,
  );
});
