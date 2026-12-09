import { Miniflare } from 'miniflare';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MONTHS_PER_YEAR } from '@rent-hub/contracts';

import { createUser } from '../../testing/account-helpers.ts';
import { createHarness } from '../../testing/auth-harness.ts';
import { applyMigrationsToD1 } from '../../testing/d1.ts';
import { RENT, RENT_REQUEST_KEY } from '../../testing/fixtures.ts';

import { createD1Database } from './d1-database.ts';
import type { SqlDatabase } from './sql-database.ts';

interface Ledger {
  expectedRents: { id: string; status: string }[];
  receipts: { unallocatedAmount: number }[];
  summary: { creditAmount: number; outstandingAmount: number };
}

interface Json<Data> {
  data: Data;
}

describe('rent records in local D1', () => {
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
  }, 30_000);

  afterAll(async () => {
    await worker?.dispose();
  });

  it('generates a schedule in one batch and records a keyed receipt once', async () => {
    const harness = createHarness(database);

    const owner = await createUser(
      harness,
      'owner@example.test',
      '198.51.100.1',
    );

    async function post<Data>(
      suffix: string,
      body: unknown,
      idempotencyKey?: string,
    ): Promise<Data> {
      const response = await harness.post(
        `/accounts/${owner.accountId}${suffix}`,
        body,
        { cookie: owner.cookie, idempotencyKey },
      );

      expect(response.ok).toBe(true);

      const json: Json<Data> = await response.json();

      return json.data;
    }

    const property = await post<{ id: string }>('/properties', {
      address: 'Rua das Flores',
      locality: 'Lisboa',
      name: 'Casa Alfama',
      postalCode: '1100-123',
    });

    const tenant = await post<{ id: string }>('/tenants', {
      name: 'Ana Silva',
    });

    const contract = await post<{ id: string }>('/contracts', {
      endDate: '2026-12-31',
      propertyId: property.id,
      startDate: '2026-01-01',
      tenantIds: [tenant.id],
    });

    await post(`/contracts/${contract.id}/sign`, {});

    const generated = await post<{ ledger: Ledger }>(
      `/contracts/${contract.id}/rent/schedule`,
      { amount: RENT, dueDay: 8, frequency: 'monthly' },
    );

    expect(generated.ledger.expectedRents).toHaveLength(MONTHS_PER_YEAR);

    const receipt = {
      allocations: [
        { amount: RENT, expectedRentId: generated.ledger.expectedRents[0].id },
      ],
      amount: RENT + 1,
      receivedDate: '2026-01-08',
    };

    await post(
      `/contracts/${contract.id}/rent-receipts`,
      receipt,
      RENT_REQUEST_KEY,
    );

    const ledger = await post<Ledger>(
      `/contracts/${contract.id}/rent-receipts`,
      receipt,
      RENT_REQUEST_KEY,
    );

    expect(ledger.receipts).toHaveLength(1);
    expect(ledger.expectedRents[0].status).toBe('settled');
    expect(ledger.summary).toMatchObject({
      creditAmount: 1,
      outstandingAmount: RENT * (MONTHS_PER_YEAR - 1),
    });
    expect(
      await database.query({
        sql: 'SELECT COUNT(*) AS entries FROM rent_history',
        values: [],
      }),
    ).toEqual([{ entries: MONTHS_PER_YEAR + 2 }]);
  }, 30_000);
});
