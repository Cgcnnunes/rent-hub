import { beforeEach, describe, expect, it } from 'vitest';
import { MONTHS_PER_YEAR, SecondsPerEnum } from '@rent-hub/contracts';

import type { SqlDatabase } from './infrastructure/sql/sql-database.ts';
import { createUser, signIn } from './testing/account-helpers.ts';
import type { TestUser } from './testing/account-helpers.ts';
import { createHarness, createMemoryDatabase } from './testing/auth-harness.ts';
import type { Harness } from './testing/auth-harness.ts';
import { RENT, RENT_REQUEST_KEY } from './testing/fixtures.ts';

const RECOVERY = 30 * SecondsPerEnum.DAY;
const OTHER_KEY = 'request-key-0000-0002';

const MONTHLY = { amount: RENT, dueDay: 8, frequency: 'monthly' };
const YEAR_2027 = { endDate: '2027-12-31', startDate: '2027-01-01' };
const FEBRUARY = {
  amount: 40_000,
  dueDate: '2026-02-20',
  periodEnd: '2026-02-28',
  periodStart: '2026-02-01',
};

interface Entry {
  amount: number;
  dueDate: string;
  id: string;
  periodEnd: string;
  periodStart: string;
  reductions: unknown[];
}

interface Ledger {
  deletedPeriods: unknown[];
  expectedRents: Entry[];
  receipts: { id: string }[];
  schedule: Record<string, unknown> | null;
  suppressedPeriods: unknown[];
}

interface Generation {
  entries: {
    amount: number;
    dueDate: string;
    isPartial: boolean;
    periodEnd: string;
    periodStart: string;
  }[];
  skipped: {
    expectedRentId: string | null;
    periodStart: string;
    reason: string;
  }[];
}

interface Generated {
  generation: Generation;
  ledger: Ledger;
}

interface Json<Data> {
  data: Data;
  error: { code: string; details?: { fields: { field: string }[] } };
}

describe('rent generation and request keys', () => {
  let database: SqlDatabase;
  let harness: Harness;
  let owner: TestUser;
  let guest: TestUser;
  let houseId: string;
  let anaId: string;
  let contractId: string;

  function send(
    method: string,
    suffix: string,
    body?: unknown,
    user: TestUser = owner,
    idempotencyKey?: string,
  ): Promise<Response> {
    return harness.send(method, `/accounts/${owner.accountId}${suffix}`, body, {
      cookie: user.cookie,
      idempotencyKey,
    });
  }

  async function data<Data>(
    response: Response | Promise<Response>,
  ): Promise<Data> {
    const json: Json<Data> = await (await response).json();

    return json.data;
  }

  async function code(response: Response | Promise<Response>): Promise<string> {
    const json: Json<unknown> = await (await response).json();

    return json.error.code;
  }

  async function fields(response: Promise<Response>): Promise<string[]> {
    const json: Json<unknown> = await (await response).json();

    return (json.error.details?.fields ?? []).map((problem) => problem.field);
  }

  async function status(response: Promise<Response>): Promise<number> {
    return (await response).status;
  }

  async function created(suffix: string, body: unknown): Promise<string> {
    const response = await send('POST', suffix, body);

    expect(response.status).toBe(201);

    return (await data<{ id: string }>(response)).id;
  }

  async function contract(
    overrides: Record<string, unknown> = {},
    sign = true,
  ): Promise<string> {
    const id = await created('/contracts', {
      endDate: '2026-12-31',
      propertyId: houseId,
      startDate: '2026-01-01',
      tenantIds: [anaId],
      ...overrides,
    });

    if (sign) {
      expect(await status(send('POST', `/contracts/${id}/sign`, {}))).toBe(200);
    }

    return id;
  }

  function ledger(id = contractId): Promise<Ledger> {
    return data<Ledger>(
      harness.get(
        `/accounts/${owner.accountId}/contracts/${id}/rent`,
        owner.cookie,
      ),
    );
  }

  function generate(
    body: unknown = MONTHLY,
    id = contractId,
    user: TestUser = owner,
  ): Promise<Response> {
    return send('POST', `/contracts/${id}/rent/schedule`, body, user);
  }

  function preview(
    body: unknown = MONTHLY,
    id = contractId,
    user: TestUser = owner,
  ): Promise<Response> {
    return send('POST', `/contracts/${id}/rent/schedule/preview`, body, user);
  }

  function addReceipt(
    body: Record<string, unknown>,
    key?: string,
    id = contractId,
  ): Promise<Response> {
    return send(
      'POST',
      `/contracts/${id}/rent-receipts`,
      { amount: RENT, receivedDate: '2026-02-10', ...body },
      owner,
      key,
    );
  }

  // Sessions end while the clock moves, so the owner signs in again afterwards.
  async function later(seconds: number): Promise<void> {
    harness.advance(seconds);

    owner.cookie = await signIn(harness, owner);
  }

  async function purgeAfterRecovery(): Promise<void> {
    await later(RECOVERY);
    await harness.purgeExpired();
  }

  function rows(sql: string): Promise<Record<string, unknown>[]> {
    return database.query({ sql, values: [] });
  }

  beforeEach(async () => {
    database = createMemoryDatabase();
    harness = createHarness(database);
    owner = await createUser(harness, 'owner@example.test', '198.51.100.1');
    guest = await createUser(harness, 'guest@example.test', '198.51.100.2');
    houseId = await created('/properties', {
      address: 'Rua das Flores',
      locality: 'Lisboa',
      name: 'Casa Alfama',
      postalCode: '1100-123',
    });
    anaId = await created('/tenants', { name: 'Ana Silva' });
    contractId = await contract();
  });

  describe('preview', () => {
    it('lists the entries of the whole contract and changes nothing', async () => {
      const response = await preview();

      expect(response.status).toBe(200);

      const result = await data<Generation>(response);

      expect(result.skipped).toEqual([]);
      expect(result.entries).toHaveLength(MONTHS_PER_YEAR);
      expect(result.entries[1]).toEqual({
        amount: RENT,
        dueDate: '2026-02-08',
        isPartial: false,
        periodEnd: '2026-02-28',
        periodStart: '2026-02-01',
      });

      const after = await ledger();

      expect(after.expectedRents).toEqual([]);
      expect(after.schedule).toBeNull();
      expect(await rows('SELECT contract_id FROM rent_ledgers')).toEqual([]);
    });
  });

  describe('generation', () => {
    it('creates the entries, remembers the schedule, and records history and activity', async () => {
      const response = await generate({ ...MONTHLY, automatic: true });

      expect(response.status).toBe(200);

      const result = await data<Generated>(response);

      expect(result.generation.entries).toHaveLength(MONTHS_PER_YEAR);
      expect(result.ledger.expectedRents).toHaveLength(MONTHS_PER_YEAR);
      expect(result.ledger.expectedRents[11]).toMatchObject({
        amount: RENT,
        dueDate: '2026-12-08',
        note: null,
        periodEnd: '2026-12-31',
        periodStart: '2026-12-01',
        status: 'open',
      });
      expect(result.ledger.schedule).toEqual({
        amount: RENT,
        automatic: true,
        dueDay: 8,
        dueMonth: 1,
        dueWeekday: null,
        frequency: 'monthly',
        updatedAt: expect.any(String),
      });
      expect(
        await rows(
          "SELECT COUNT(*) AS entries FROM rent_history WHERE action = 'added' AND subject_type = 'expected_rent'",
        ),
      ).toEqual([{ entries: MONTHS_PER_YEAR }]);
      expect(
        await rows(
          "SELECT action, resource_type, resource_id FROM activity_logs WHERE area = 'payments'",
        ),
      ).toEqual([
        {
          action: 'rent_generated',
          resource_id: contractId,
          resource_type: 'contract',
        },
      ]);
    });

    it('creates nothing the second time and reports every period as existing', async () => {
      await generate();

      const again = await data<Generated>(generate());

      expect(again.generation.entries).toEqual([]);
      expect(again.generation.skipped).toHaveLength(MONTHS_PER_YEAR);
      expect(
        new Set(again.generation.skipped.map((skipped) => skipped.reason)),
      ).toEqual(new Set(['existing']));
      expect(again.ledger.expectedRents).toHaveLength(MONTHS_PER_YEAR);
    });

    it('creates no duplicates when two requests arrive together', async () => {
      const responses = await Promise.all([generate(), generate()]);

      const statuses = responses.map((response) => response.status).sort();

      expect(statuses[0]).toBe(200);
      expect([200, 409]).toContain(statuses[1]);
      expect((await ledger()).expectedRents).toHaveLength(MONTHS_PER_YEAR);
    });

    it('leaves an existing entry of the same period unchanged and names it', async () => {
      const response = await send(
        'POST',
        `/contracts/${contractId}/expected-rents`,
        FEBRUARY,
      );

      const [manual] = (await data<Ledger>(response)).expectedRents;

      const result = await data<Generated>(generate());

      expect(result.generation.entries).toHaveLength(MONTHS_PER_YEAR - 1);
      expect(result.generation.skipped).toEqual([
        {
          expectedRentId: manual.id,
          periodEnd: '2026-02-28',
          periodStart: '2026-02-01',
          reason: 'existing',
        },
      ]);
      expect(
        result.ledger.expectedRents.find((entry) => entry.id === manual.id),
      ).toMatchObject({ amount: 40_000, dueDate: '2026-02-20' });
    });

    it('flags the periods that an entry with other dates overlaps instead of filling them', async () => {
      await send('POST', `/contracts/${contractId}/expected-rents`, {
        ...FEBRUARY,
        periodEnd: '2026-02-14',
        periodStart: '2026-01-15',
      });

      const result = await data<Generated>(generate());

      expect(
        result.generation.skipped.map(
          (skipped) => `${skipped.periodStart} ${skipped.reason}`,
        ),
      ).toEqual(['2026-01-01 overlapping', '2026-02-01 overlapping']);
      expect(result.ledger.expectedRents).toHaveLength(MONTHS_PER_YEAR - 1);
    });

    it('skips a deleted period, then a suppressed one, and fills it once re-enabled', async () => {
      const first = await data<Generated>(generate());

      const march = first.ledger.expectedRents[2];

      await send('DELETE', `/expected-rents/${march.id}`, {});

      const whileDeleted = await data<Generated>(generate());

      expect(whileDeleted.generation.entries).toEqual([]);
      expect(
        whileDeleted.generation.skipped.filter(
          (skipped) => skipped.reason !== 'existing',
        ),
      ).toEqual([
        {
          expectedRentId: march.id,
          periodEnd: '2026-03-31',
          periodStart: '2026-03-01',
          reason: 'deleted',
        },
      ]);

      await purgeAfterRecovery();

      const whileSuppressed = await data<Generated>(generate());

      expect(whileSuppressed.generation.entries).toEqual([]);
      expect(
        whileSuppressed.generation.skipped.filter(
          (skipped) => skipped.reason !== 'existing',
        ),
      ).toEqual([
        {
          expectedRentId: null,
          periodEnd: '2026-03-31',
          periodStart: '2026-03-01',
          reason: 'suppressed',
        },
      ]);

      await send(
        'POST',
        `/contracts/${contractId}/rent/suppressed-periods/re-enable`,
        { periodEnd: '2026-03-31', periodStart: '2026-03-01' },
      );

      const afterwards = await data<Generated>(generate());

      expect(
        afterwards.generation.entries.map((entry) => entry.periodStart),
      ).toEqual(['2026-03-01']);
      expect(afterwards.ledger.expectedRents).toHaveLength(MONTHS_PER_YEAR);
    });

    it('cuts the first and last period to the contract and takes their agreed amounts', async () => {
      const partial = await contract({
        endDate: '2027-05-10',
        startDate: '2027-03-15',
      });

      const result = await data<Generated>(
        generate(
          { ...MONTHLY, firstPeriodAmount: 27_000, lastPeriodAmount: 16_000 },
          partial,
        ),
      );

      expect(result.generation.entries).toEqual([
        {
          amount: 27_000,
          dueDate: '2027-03-08',
          isPartial: true,
          periodEnd: '2027-03-31',
          periodStart: '2027-03-15',
        },
        {
          amount: RENT,
          dueDate: '2027-04-08',
          isPartial: false,
          periodEnd: '2027-04-30',
          periodStart: '2027-04-01',
        },
        {
          amount: 16_000,
          dueDate: '2027-05-08',
          isPartial: true,
          periodEnd: '2027-05-10',
          periodStart: '2027-05-01',
        },
      ]);
    });

    it('refuses an agreed partial amount when that period is complete', async () => {
      expect(
        await fields(preview({ ...MONTHLY, firstPeriodAmount: 1 })),
      ).toEqual(['firstPeriodAmount']);
      expect(
        await fields(generate({ ...MONTHLY, lastPeriodAmount: 1 })),
      ).toEqual(['lastPeriodAmount']);
      expect((await ledger()).schedule).toBeNull();
    });

    it('generates weekly rent from Monday to Sunday with the chosen weekday', async () => {
      const weeks = await contract({
        endDate: '2027-03-14',
        startDate: '2027-03-03',
      });

      const result = await data<Generation>(
        preview({ amount: 12_000, dueWeekday: 1, frequency: 'weekly' }, weeks),
      );

      // 2027-03-03 is a Wednesday.
      expect(
        result.entries.map(
          (entry) =>
            `${entry.periodStart}..${entry.periodEnd} due ${entry.dueDate}`,
        ),
      ).toEqual([
        '2027-03-03..2027-03-07 due 2027-03-01',
        '2027-03-08..2027-03-14 due 2027-03-08',
      ]);
    });

    it('rejects terms that do not fit the frequency', async () => {
      expect(
        await fields(generate({ amount: RENT, frequency: 'monthly' })),
      ).toEqual(['dueDay']);
      expect(
        await fields(generate({ ...MONTHLY, dueDay: null, dueWeekday: 2 })),
      ).toEqual(['dueWeekday']);
      expect(await fields(generate({ ...MONTHLY, dueMonth: 2 }))).toEqual([
        'dueMonth',
      ]);
      expect(
        await fields(generate({ amount: RENT, frequency: 'weekly' })),
      ).toEqual(['dueWeekday']);
      expect(
        (
          await fields(
            generate({
              automatic: 'yes',
              dueDay: 1.5,
              extra: 1,
              frequency: 'daily',
            }),
          )
        ).sort(),
      ).toEqual(['amount', 'automatic', 'dueDay', 'extra', 'frequency']);
      expect((await ledger()).expectedRents).toEqual([]);
    });

    it('accepts the due month of a quarter', async () => {
      const result = await data<Generation>(
        preview({
          amount: RENT,
          dueDay: 31,
          dueMonth: 2,
          frequency: 'quarterly',
        }),
      );

      expect(result.entries.map((entry) => entry.dueDate)).toEqual([
        '2026-02-28',
        '2026-05-31',
        '2026-08-31',
        '2026-11-30',
      ]);
    });

    it('refuses a schedule with more periods than one request may create', async () => {
      const decades = await contract({
        endDate: '2042-12-31',
        startDate: '2030-01-01',
      });

      const weekly = { amount: RENT, dueWeekday: 1, frequency: 'weekly' };

      expect(await code(preview(weekly, decades))).toBe(
        'RENT_SCHEDULE_TOO_LONG',
      );
      expect(await code(generate(weekly, decades))).toBe(
        'RENT_SCHEDULE_TOO_LONG',
      );
      expect((await ledger(decades)).expectedRents).toEqual([]);
    });

    it('stops at the early end of a contract', async () => {
      await send('PUT', `/contracts/${contractId}/early-end`, {
        date: '2026-06-15',
      });

      const result = await data<Generation>(preview());

      expect(result.entries).toHaveLength(6);
      expect(result.entries[5]).toMatchObject({
        isPartial: true,
        periodEnd: '2026-06-15',
      });
    });

    it('needs a signed contract and editing access to payments', async () => {
      const draft = await contract(YEAR_2027, false);

      expect(await code(generate(MONTHLY, draft))).toBe('CONTRACT_NOT_SIGNED');
      expect(await code(preview(MONTHLY, draft))).toBe('CONTRACT_NOT_SIGNED');

      await harness.post(
        `/accounts/${owner.accountId}/invitations`,
        { access: { payments: 'viewer' }, email: guest.email },
        { cookie: owner.cookie },
      );
      await harness.post(
        '/invitations/accept',
        { token: harness.lastToken() },
        { clientAddress: guest.clientAddress, cookie: guest.cookie },
      );

      expect(await status(generate(MONTHLY, contractId, guest))).toBe(403);
      expect(await status(preview(MONTHLY, contractId, guest))).toBe(403);
      expect(
        await status(
          send(
            'PATCH',
            `/contracts/${contractId}/rent/schedule`,
            { automatic: true },
            guest,
          ),
        ),
      ).toBe(403);
    });
  });

  describe('renewals', () => {
    const path = (): string => `/contracts/${contractId}/renewals`;

    beforeEach(async () => {
      contractId = await contract({
        ...YEAR_2027,
        renewalMonths: MONTHS_PER_YEAR,
      });
    });

    it('generates the entries of a confirmed renewal when the schedule is automatic', async () => {
      await generate({ ...MONTHLY, automatic: true });

      expect(await status(send('POST', path(), {}))).toBe(201);

      const after = await ledger();

      expect(after.expectedRents).toHaveLength(2 * MONTHS_PER_YEAR);
      expect(after.expectedRents[23]).toMatchObject({
        amount: RENT,
        dueDate: '2028-12-08',
        periodStart: '2028-12-01',
      });
      expect(
        await rows(
          "SELECT actor_user_id FROM activity_logs WHERE action = 'rent_generated' ORDER BY rowid",
        ),
      ).toEqual([
        { actor_user_id: owner.userId },
        { actor_user_id: owner.userId },
      ]);
    });

    it('generates nothing for a renewal when the schedule is not automatic or there is none', async () => {
      expect(await status(send('POST', path(), {}))).toBe(201);
      expect((await ledger()).expectedRents).toEqual([]);

      await generate();

      expect(await status(send('POST', path(), {}))).toBe(201);
      expect(
        (await ledger()).expectedRents.filter(
          (entry) => entry.periodStart >= '2029-01-01',
        ),
      ).toEqual([]);
    });

    it('turns automatic generation on and off without generating', async () => {
      const schedule = `/contracts/${contractId}/rent/schedule`;

      expect(await status(send('PATCH', schedule, { automatic: true }))).toBe(
        404,
      );

      await generate({ ...MONTHLY, automatic: true });

      const response = await send('PATCH', schedule, { automatic: false });

      expect(response.status).toBe(200);
      expect((await data<Ledger>(response)).schedule).toMatchObject({
        automatic: false,
        dueDay: 8,
      });
      expect(await status(send('PATCH', schedule, {}))).toBe(422);
      expect(await status(send('POST', path(), {}))).toBe(201);
      expect((await ledger()).expectedRents).toHaveLength(MONTHS_PER_YEAR);
    });
  });

  describe('contracts that leave the signed state', () => {
    it('lose their schedule on return to draft', async () => {
      const month = await contract({
        endDate: '2027-01-31',
        startDate: '2027-01-01',
      });

      const result = await data<Generated>(generate(MONTHLY, month));

      await send(
        'DELETE',
        `/expected-rents/${result.ledger.expectedRents[0].id}`,
        {},
      );
      await purgeAfterRecovery();

      expect(await rows('SELECT contract_id FROM rent_schedules')).toEqual([
        { contract_id: month },
      ]);
      expect(
        await status(send('POST', `/contracts/${month}/return-to-draft`, {})),
      ).toBe(200);
      expect(await rows('SELECT contract_id FROM rent_schedules')).toEqual([]);

      await send('DELETE', `/contracts/${month}`, {});
      await purgeAfterRecovery();

      expect(await rows('SELECT id FROM contracts')).toEqual([
        { id: contractId },
      ]);
    });
  });

  describe('request keys', () => {
    it('record a receipt once when the same request is sent twice', async () => {
      const first = await addReceipt({}, RENT_REQUEST_KEY);

      const second = await addReceipt({}, RENT_REQUEST_KEY);

      expect(first.status).toBe(201);
      expect(second.status).toBe(201);
      expect((await data<Ledger>(second)).receipts).toHaveLength(1);
      expect(
        await rows('SELECT request_key, contract_id FROM rent_request_keys'),
      ).toEqual([{ contract_id: contractId, request_key: RENT_REQUEST_KEY }]);
    });

    it('record two receipts without a key or with different keys', async () => {
      await addReceipt({});
      await addReceipt({});
      await addReceipt({}, RENT_REQUEST_KEY);
      await addReceipt({}, OTHER_KEY);

      expect((await ledger()).receipts).toHaveLength(4);
    });

    it('answer a repeated request even when its allocation would no longer fit', async () => {
      const result = await data<Generated>(generate());

      const allocations = [
        { amount: RENT, expectedRentId: result.ledger.expectedRents[0].id },
      ];

      expect(await status(addReceipt({ allocations }, RENT_REQUEST_KEY))).toBe(
        201,
      );
      expect(await status(addReceipt({ allocations }, RENT_REQUEST_KEY))).toBe(
        201,
      );
      expect(await code(addReceipt({ allocations }, OTHER_KEY))).toBe(
        'ALLOCATION_TOO_LARGE',
      );
      expect((await ledger()).receipts).toHaveLength(1);
    });

    it('refuse a key that was used for a different request or contract', async () => {
      const other = await contract(YEAR_2027);

      await addReceipt({}, RENT_REQUEST_KEY);

      expect(
        await code(addReceipt({ amount: RENT + 1 }, RENT_REQUEST_KEY)),
      ).toBe('IDEMPOTENCY_KEY_REUSED');
      expect(await code(addReceipt({}, RENT_REQUEST_KEY, other))).toBe(
        'IDEMPOTENCY_KEY_REUSED',
      );
      expect((await ledger()).receipts).toHaveLength(1);
      expect((await ledger(other)).receipts).toEqual([]);
    });

    it('reject a malformed key', async () => {
      expect(await status(addReceipt({}, 'short'))).toBe(400);
      expect(
        await status(addReceipt({}, `${RENT_REQUEST_KEY} with spaces`)),
      ).toBe(400);
      expect((await ledger()).receipts).toEqual([]);
    });

    it('record a reduction once when the same request is sent twice', async () => {
      const result = await data<Generated>(generate());

      const [january] = result.ledger.expectedRents;

      const reduce = (): Promise<Response> =>
        send(
          'POST',
          `/expected-rents/${january.id}/reductions`,
          { amount: RENT, explanation: 'Obras' },
          owner,
          RENT_REQUEST_KEY,
        );

      expect(await status(reduce())).toBe(201);

      const second = await reduce();

      expect(second.status).toBe(201);
      expect(
        (await data<Ledger>(second)).expectedRents[0].reductions,
      ).toHaveLength(1);
    });

    it('forget a key after a day', async () => {
      await addReceipt({}, RENT_REQUEST_KEY);
      await later(SecondsPerEnum.DAY + 1);
      await addReceipt({}, RENT_REQUEST_KEY);

      expect((await ledger()).receipts).toHaveLength(2);
      expect(await rows('SELECT request_key FROM rent_request_keys')).toEqual([
        { request_key: RENT_REQUEST_KEY },
      ]);
    });
  });
});
