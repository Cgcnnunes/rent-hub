import { beforeEach, describe, expect, it } from 'vitest';
import { SecondsPerEnum } from '@rent-hub/contracts';

import type { SqlDatabase } from './infrastructure/sql/sql-database.ts';
import { createSqlRentRepository } from './infrastructure/sql/sql-rent-repository.ts';
import { createUser, signIn } from './testing/account-helpers.ts';
import type { TestUser } from './testing/account-helpers.ts';
import { createHarness, createMemoryDatabase } from './testing/auth-harness.ts';
import type { Harness } from './testing/auth-harness.ts';
import { RENT } from './testing/fixtures.ts';

const RECOVERY = 30 * SecondsPerEnum.DAY;
// The harness clock starts on 2026-03-01.
const JANUARY = {
  amount: RENT,
  dueDate: '2026-01-08',
  periodEnd: '2026-01-31',
  periodStart: '2026-01-01',
};
const FEBRUARY = {
  amount: RENT,
  dueDate: '2026-02-08',
  periodEnd: '2026-02-28',
  periodStart: '2026-02-01',
};
const MARCH = {
  amount: RENT,
  dueDate: '2026-03-01',
  periodEnd: '2026-03-31',
  periodStart: '2026-03-01',
};
const MARCH_2027 = {
  ...MARCH,
  periodEnd: '2027-03-31',
  periodStart: '2027-03-01',
};
const YEAR_2027 = { endDate: '2027-12-31', startDate: '2027-01-01' };

interface Allocation {
  amount: number;
  expectedRentId: string;
}

interface Entry {
  allocatedAmount: number;
  allocations: (Allocation & { receiptId: string })[];
  amount: number;
  dueDate: string;
  id: string;
  periodStart: string;
  reducedAmount: number;
  reductions: { amount: number; explanation: string; id: string }[];
  remainingAmount: number;
  status: string;
  unallocatedAmount: number;
}

interface Ledger {
  contract: Record<string, unknown>;
  deletedPeriods: unknown[];
  expectedRents: Entry[];
  receipts: Entry[];
  summary: Record<string, number>;
  suppressedPeriods: unknown[];
}

interface Json<Data> {
  data: Data;
  error: { code: string; details?: { fields: { field: string }[] } };
}

type History = Record<string, unknown>[];

describe('rent payments', () => {
  let database: SqlDatabase;
  let harness: Harness;
  let owner: TestUser;
  let guest: TestUser;
  let outsider: TestUser;
  let houseId: string;
  let anaId: string;
  let contractId: string;

  function send(
    method: string,
    suffix: string,
    body?: unknown,
    user: TestUser = owner,
    account: TestUser = owner,
  ): Promise<Response> {
    return harness.send(
      method,
      `/accounts/${account.accountId}${suffix}`,
      body,
      { cookie: user.cookie },
    );
  }

  function get(suffix: string, user: TestUser = owner): Promise<Response> {
    return harness.get(`/accounts/${owner.accountId}${suffix}`, user.cookie);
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

  function ledger(user: TestUser = owner, id = contractId): Promise<Ledger> {
    return data<Ledger>(get(`/contracts/${id}/rent`, user));
  }

  function addExpected(
    body: unknown,
    id = contractId,
    user: TestUser = owner,
    account: TestUser = owner,
  ): Promise<Response> {
    return send('POST', `/contracts/${id}/expected-rents`, body, user, account);
  }

  // Returns the id of the entry the request added.
  async function expected(
    body: typeof MARCH,
    id = contractId,
  ): Promise<string> {
    const response = await addExpected(body, id);

    expect(response.status).toBe(201);

    const entry = (await data<Ledger>(response)).expectedRents.find(
      (candidate) => candidate.periodStart === body.periodStart,
    );

    if (!entry) throw new Error('Expected the new entry');

    return entry.id;
  }

  function addReceipt(
    amount: number,
    allocations: Allocation[] = [],
    user: TestUser = owner,
  ): Promise<Response> {
    return send(
      'POST',
      `/contracts/${contractId}/rent-receipts`,
      { allocations, amount, receivedDate: '2026-02-10' },
      user,
    );
  }

  async function receipt(
    amount: number,
    allocations: Allocation[] = [],
  ): Promise<string> {
    const before = (await ledger()).receipts.map((entry) => entry.id);

    const response = await addReceipt(amount, allocations);

    expect(response.status).toBe(201);

    const entry = (await data<Ledger>(response)).receipts.find(
      (candidate) => !before.includes(candidate.id),
    );

    if (!entry) throw new Error('Expected the new receipt');

    return entry.id;
  }

  function reduce(expectedRentId: string, body: unknown): Promise<Response> {
    return send('POST', `/expected-rents/${expectedRentId}/reductions`, body);
  }

  async function entryOf(id: string): Promise<Entry> {
    const all = await ledger();

    const entry = [...all.expectedRents, ...all.receipts].find(
      (candidate) => candidate.id === id,
    );

    if (!entry) throw new Error('Expected the record');

    return entry;
  }

  function history(): Promise<History> {
    return data<History>(get(`/contracts/${contractId}/rent/history`));
  }

  async function join(access: Record<string, string>): Promise<void> {
    await harness.post(
      `/accounts/${owner.accountId}/invitations`,
      { access, email: guest.email },
      { cookie: owner.cookie },
    );

    const accepted = await harness.post(
      '/invitations/accept',
      { token: harness.lastToken() },
      { clientAddress: guest.clientAddress, cookie: guest.cookie },
    );

    expect(accepted.status).toBe(200);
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
    outsider = await createUser(harness, 'other@example.test', '198.51.100.3');
    houseId = await created('/properties', {
      address: 'Rua das Flores',
      locality: 'Lisboa',
      name: 'Casa Alfama',
      postalCode: '1100-123',
    });
    anaId = await created('/tenants', { name: 'Ana Silva' });
    contractId = await contract({ rentAmount: RENT, rentFrequency: 'monthly' });
  });

  describe('expected rent', () => {
    it('records an entry with its period, due date and derived balance', async () => {
      const response = await addExpected({ ...MARCH, note: '  Março  ' });

      expect(response.status).toBe(201);

      const result = await data<Ledger>(response);

      expect(result.expectedRents).toHaveLength(1);
      expect(result.expectedRents[0]).toMatchObject({
        ...MARCH,
        allocatedAmount: 0,
        allocations: [],
        note: 'Março',
        reducedAmount: 0,
        reductions: [],
        remainingAmount: RENT,
        status: 'open',
      });
      expect(result.contract).toMatchObject({
        endDate: '2026-12-31',
        id: contractId,
        property: { id: houseId, name: 'Casa Alfama' },
        rentAmount: RENT,
        rentFrequency: 'monthly',
        room: null,
        signers: [{ id: anaId, name: 'Ana Silva' }],
        startDate: '2026-01-01',
        status: 'signed',
      });
      expect(result.summary).toEqual({
        allocatedAmount: 0,
        creditAmount: 0,
        expectedAmount: RENT,
        outstandingAmount: RENT,
        overdueAmount: 0,
        receivedAmount: 0,
        reducedAmount: 0,
      });
    });

    it('rejects missing, malformed and unknown fields', async () => {
      const response = await addExpected({
        amount: 10.5,
        dueDate: '2026-02-30',
        extra: true,
        periodEnd: '',
      });

      expect(response.status).toBe(422);

      const json: Json<unknown> = await response.json();

      expect(
        json.error.details?.fields.map((problem) => problem.field).sort(),
      ).toEqual(['amount', 'dueDate', 'extra', 'periodEnd', 'periodStart']);
    });

    it('rejects a period that ends before it starts or misses the contract', async () => {
      expect(
        await status(addExpected({ ...MARCH, periodEnd: '2026-02-28' })),
      ).toBe(422);
      expect(await status(addExpected(MARCH_2027))).toBe(422);
    });

    it('accepts a partial first period that starts before the contract', async () => {
      const midMonth = await contract({
        endDate: '2027-12-31',
        startDate: '2027-03-15',
      });

      await expected({ ...MARCH_2027, dueDate: '2027-03-08' }, midMonth);

      expect((await ledger(owner, midMonth)).expectedRents).toHaveLength(1);
    });

    it('keeps one entry per contract and period', async () => {
      await expected(MARCH);

      expect(await code(addExpected(MARCH))).toBe('RENT_PERIOD_TAKEN');
    });

    it('lets only one of two simultaneous entries for a period through', async () => {
      const responses = await Promise.all([
        addExpected(MARCH),
        addExpected(MARCH),
      ]);

      expect(responses.map((response) => response.status).sort()).toEqual([
        201, 409,
      ]);
      expect((await ledger()).expectedRents).toHaveLength(1);
    });

    it('applies a change only to the version it was computed from', async () => {
      const repository = createSqlRentRepository(database);

      const stale = await repository.ledger(owner.accountId, contractId);

      const now = harness.now().toISOString();

      await expected(MARCH);

      const applied = await repository.apply({
        accountId: owner.accountId,
        activity: {
          accountId: owner.accountId,
          action: 'created',
          actorUserId: owner.userId,
          area: 'payments',
          associatedArea: null,
          id: 'stale-activity',
          occurredAt: now,
          resourceId: 'stale',
          resourceType: 'expected_rent',
        },
        contractId,
        deletion: null,
        expectedVersion: stale.version,
        history: [],
        operations: [
          {
            kind: 'insert_expected',
            record: {
              amount: RENT,
              createdAt: now,
              dueDate: '2026-04-08',
              endDate: '2026-04-30',
              id: 'stale',
              note: null,
              startDate: '2026-04-01',
              updatedAt: now,
            },
          },
        ],
      });

      expect(applied).toBe(false);
      expect((await ledger()).expectedRents).toHaveLength(1);
      expect(
        await rows("SELECT id FROM activity_logs WHERE id = 'stale-activity'"),
      ).toEqual([]);
    });

    it('records rent only for a signed contract', async () => {
      const draft = await contract(YEAR_2027, false);

      expect(await code(addExpected(MARCH_2027, draft))).toBe(
        'CONTRACT_NOT_SIGNED',
      );
      expect((await ledger(owner, draft)).expectedRents).toEqual([]);
    });

    it('changes an entry and keeps the correction in the history', async () => {
      const id = await expected(MARCH);

      const response = await send('PATCH', `/expected-rents/${id}`, {
        amount: 45_000,
        dueDate: '2026-03-05',
      });

      expect(response.status).toBe(200);
      expect(await entryOf(id)).toMatchObject({
        amount: 45_000,
        dueDate: '2026-03-05',
      });

      const entries = await history();

      expect(entries).toHaveLength(2);
      expect(entries).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            action: 'changed',
            actorUserId: owner.userId,
            amountAfter: 45_000,
            amountBefore: RENT,
            dateAfter: '2026-03-05',
            dateBefore: '2026-03-01',
            subjectId: id,
            subjectType: 'expected_rent',
          }),
          expect.objectContaining({ action: 'added', amountAfter: RENT }),
        ]),
      );
    });

    it('refuses an amount below what is already settled and a taken period', async () => {
      const january = await expected(JANUARY);

      const february = await expected(FEBRUARY);

      await receipt(30_000, [{ amount: 30_000, expectedRentId: january }]);

      expect(
        await code(
          send('PATCH', `/expected-rents/${january}`, { amount: 29_999 }),
        ),
      ).toBe('AMOUNT_BELOW_SETTLED');
      expect(
        await code(
          send('PATCH', `/expected-rents/${february}`, {
            periodEnd: JANUARY.periodEnd,
            periodStart: JANUARY.periodStart,
          }),
        ),
      ).toBe('RENT_PERIOD_TAKEN');
      expect(
        await status(
          send('PATCH', `/expected-rents/${january}`, { amount: 30_000 }),
        ),
      ).toBe(200);
      expect((await entryOf(january)).status).toBe('settled');
    });
  });

  describe('overdue rent', () => {
    it('is not overdue on the due date and is overdue the day after', async () => {
      const march = await expected(MARCH);

      expect((await entryOf(march)).status).toBe('open');
      expect((await ledger()).summary.overdueAmount).toBe(0);

      await later(SecondsPerEnum.DAY);

      expect((await entryOf(march)).status).toBe('overdue');
      expect((await ledger()).summary.overdueAmount).toBe(RENT);
    });

    it('keeps a partly paid rent overdue for what remains, and credit does not lower it', async () => {
      const january = await expected(JANUARY);

      await receipt(20_000, [{ amount: 20_000, expectedRentId: january }]);
      await receipt(90_000);

      expect(await entryOf(january)).toMatchObject({
        allocatedAmount: 20_000,
        remainingAmount: 30_000,
        status: 'overdue',
      });
      expect((await ledger()).summary).toMatchObject({
        creditAmount: 90_000,
        outstandingAmount: 30_000,
        overdueAmount: 30_000,
        receivedAmount: 110_000,
      });
    });

    it('is settled once receipts and reductions cover it', async () => {
      const january = await expected(JANUARY);

      await receipt(40_000, [{ amount: 40_000, expectedRentId: january }]);
      await reduce(january, { amount: 10_000, explanation: 'Obras' });

      expect(await entryOf(january)).toMatchObject({
        remainingAmount: 0,
        status: 'settled',
      });
      expect((await ledger()).summary.overdueAmount).toBe(0);
    });

    it('shows a rent that is partly paid before its due date as partial', async () => {
      const april = await expected({
        ...MARCH,
        dueDate: '2026-04-08',
        periodEnd: '2026-04-30',
        periodStart: '2026-04-01',
      });

      await receipt(10_000, [{ amount: 10_000, expectedRentId: april }]);

      expect((await entryOf(april)).status).toBe('partial');
    });
  });

  describe('receipts and allocations', () => {
    it('allocates several receipts to one rent and one receipt across months', async () => {
      const january = await expected(JANUARY);

      const february = await expected(FEBRUARY);

      const first = await receipt(20_000, [
        { amount: 20_000, expectedRentId: january },
      ]);

      const second = await receipt(70_000, [
        { amount: 30_000, expectedRentId: january },
        { amount: 40_000, expectedRentId: february },
      ]);

      expect((await entryOf(january)).allocations).toEqual(
        expect.arrayContaining([
          { amount: 20_000, expectedRentId: january, receiptId: first },
          { amount: 30_000, expectedRentId: january, receiptId: second },
        ]),
      );
      expect(await entryOf(january)).toMatchObject({ status: 'settled' });
      expect(await entryOf(february)).toMatchObject({
        remainingAmount: 10_000,
        status: 'overdue',
      });
      expect(await entryOf(second)).toMatchObject({
        allocatedAmount: 70_000,
        unallocatedAmount: 0,
      });
    });

    it('keeps what is not allocated as credit of the contract', async () => {
      const january = await expected(JANUARY);

      const id = await receipt(60_000, [
        { amount: 50_000, expectedRentId: january },
      ]);

      expect((await entryOf(id)).unallocatedAmount).toBe(10_000);
      expect((await ledger()).summary.creditAmount).toBe(10_000);
    });

    it('refuses allocations beyond the rent, beyond the receipt, repeated, or of another contract', async () => {
      const january = await expected(JANUARY);

      const other = await contract(YEAR_2027);

      const foreign = await expected(MARCH_2027, other);

      expect(
        await code(
          addReceipt(60_000, [{ amount: 50_001, expectedRentId: january }]),
        ),
      ).toBe('ALLOCATION_TOO_LARGE');
      expect(
        await code(
          addReceipt(10_000, [{ amount: 10_001, expectedRentId: january }]),
        ),
      ).toBe('ALLOCATIONS_EXCEED_RECEIPT');
      expect(
        await status(
          addReceipt(10_000, [
            { amount: 1, expectedRentId: january },
            { amount: 1, expectedRentId: january },
          ]),
        ),
      ).toBe(422);
      expect(
        await status(
          addReceipt(10_000, [{ amount: 1, expectedRentId: foreign }]),
        ),
      ).toBe(422);
      expect((await ledger()).receipts).toEqual([]);
    });

    it('suggests the oldest outstanding rent first', async () => {
      const march = await expected(MARCH);

      const january = await expected(JANUARY);

      const february = await expected(FEBRUARY);

      await receipt(45_000, [{ amount: 45_000, expectedRentId: january }]);

      const suggestion = await data<unknown[]>(
        get(`/contracts/${contractId}/rent/allocation-suggestion?amount=70000`),
      );

      expect(suggestion).toEqual([
        { amount: 5000, expectedRentId: january },
        { amount: 50_000, expectedRentId: february },
        { amount: 15_000, expectedRentId: march },
      ]);
    });

    it('suggests again for a receipt as if its own allocations were not there', async () => {
      const january = await expected(JANUARY);

      const february = await expected(FEBRUARY);

      const id = await receipt(60_000, [
        { amount: 10_000, expectedRentId: february },
      ]);

      const path = `/contracts/${contractId}/rent/allocation-suggestion`;

      expect(await data<unknown[]>(get(`${path}?receiptId=${id}`))).toEqual([
        { amount: RENT, expectedRentId: january },
        { amount: 10_000, expectedRentId: february },
      ]);
      expect(await status(get(path))).toBe(400);
    });

    it('does not shrink a receipt below its allocations without the reviewed list', async () => {
      const january = await expected(JANUARY);

      const february = await expected(FEBRUARY);

      const id = await receipt(80_000, [
        { amount: 50_000, expectedRentId: january },
        { amount: 30_000, expectedRentId: february },
      ]);

      expect(
        await code(send('PATCH', `/rent-receipts/${id}`, { amount: 60_000 })),
      ).toBe('ALLOCATIONS_EXCEED_RECEIPT');
      expect(await entryOf(id)).toMatchObject({
        allocatedAmount: 80_000,
        amount: 80_000,
      });

      const corrected = await send('PATCH', `/rent-receipts/${id}`, {
        allocations: [
          { amount: 50_000, expectedRentId: january },
          { amount: 10_000, expectedRentId: february },
        ],
        amount: 60_000,
        receivedDate: '2026-02-12',
      });

      expect(corrected.status).toBe(200);
      expect(await entryOf(february)).toMatchObject({
        remainingAmount: 40_000,
      });
      expect(await history()).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            action: 'changed',
            amountAfter: 60_000,
            amountBefore: 80_000,
            dateAfter: '2026-02-12',
            dateBefore: '2026-02-10',
            subjectId: id,
            subjectType: 'rent_receipt',
          }),
          expect.objectContaining({
            action: 'changed',
            amountAfter: 10_000,
            amountBefore: 30_000,
            relatedId: february,
            subjectId: id,
            subjectType: 'rent_allocation',
          }),
        ]),
      );
    });

    it('moves and removes allocations when the list is sent alone', async () => {
      const january = await expected(JANUARY);

      const february = await expected(FEBRUARY);

      const id = await receipt(50_000, [
        { amount: 50_000, expectedRentId: january },
      ]);

      await send('PATCH', `/rent-receipts/${id}`, {
        allocations: [{ amount: 50_000, expectedRentId: february }],
      });

      expect((await entryOf(january)).allocatedAmount).toBe(0);
      expect((await entryOf(february)).status).toBe('settled');

      await send('PATCH', `/rent-receipts/${id}`, { allocations: [] });

      expect((await entryOf(id)).unallocatedAmount).toBe(50_000);
    });

    it('deletes a receipt only once it has no allocations, and restores it as credit', async () => {
      const january = await expected(JANUARY);

      const id = await receipt(50_000, [
        { amount: 50_000, expectedRentId: january },
      ]);

      expect(await code(send('DELETE', `/rent-receipts/${id}`, {}))).toBe(
        'RECEIPT_ALLOCATED',
      );

      await send('PATCH', `/rent-receipts/${id}`, { allocations: [] });

      expect(await status(send('DELETE', `/rent-receipts/${id}`, {}))).toBe(
        204,
      );
      expect((await ledger()).receipts).toEqual([]);
      expect((await ledger()).summary.creditAmount).toBe(0);
      expect(await data<unknown[]>(get('/deleted-items'))).toEqual([
        expect.objectContaining({
          area: 'payments',
          label: '2026-02-10',
          resourceId: id,
          resourceType: 'rent_receipt',
        }),
      ]);
      expect(
        await status(
          send('POST', `/deleted-items/rent_receipt/${id}/restore`, {}),
        ),
      ).toBe(204);
      expect(await entryOf(id)).toMatchObject({
        allocations: [],
        unallocatedAmount: 50_000,
      });
      expect((await entryOf(january)).allocatedAmount).toBe(0);
      expect(await history()).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            action: 'removed',
            amountBefore: 50_000,
            relatedId: january,
            subjectType: 'rent_allocation',
          }),
        ]),
      );
    });

    it('purges a deleted receipt and its history after the recovery period', async () => {
      const id = await receipt(50_000);

      await send('DELETE', `/rent-receipts/${id}`, {});
      await purgeAfterRecovery();

      expect(await rows('SELECT id FROM rent_receipts')).toEqual([]);
      expect(await rows('SELECT id FROM rent_history')).toEqual([]);
    });
  });

  describe('reductions', () => {
    it('reduces a rent without touching its original amount or the receipts', async () => {
      const january = await expected(JANUARY);

      const response = await reduce(january, {
        amount: 15_000,
        explanation: ' Sem água quente ',
      });

      expect(response.status).toBe(201);
      expect(await entryOf(january)).toMatchObject({
        amount: RENT,
        reducedAmount: 15_000,
        reductions: [{ amount: 15_000, explanation: 'Sem água quente' }],
        remainingAmount: 35_000,
      });
      expect((await ledger()).summary).toMatchObject({
        expectedAmount: RENT,
        receivedAmount: 0,
        reducedAmount: 15_000,
      });
    });

    it('refuses a reduction greater than what remains and one without an explanation', async () => {
      const january = await expected(JANUARY);

      await receipt(30_000, [{ amount: 30_000, expectedRentId: january }]);

      expect(
        await code(reduce(january, { amount: 20_001, explanation: 'Obras' })),
      ).toBe('REDUCTION_TOO_LARGE');
      expect(await status(reduce(january, { amount: 100 }))).toBe(422);
      expect(
        await status(reduce(january, { amount: 20_000, explanation: 'Obras' })),
      ).toBe(201);
    });

    it('changes and removes a reduction, keeping both in the history', async () => {
      const january = await expected(JANUARY);

      await reduce(january, { amount: 10_000, explanation: 'Obras' });

      const [reduction] = (await entryOf(january)).reductions;

      const path = `/rent-reductions/${reduction.id}`;

      expect(await code(send('PATCH', path, { amount: 50_001 }))).toBe(
        'REDUCTION_TOO_LARGE',
      );

      await send('PATCH', path, { amount: 50_000 });

      expect((await entryOf(january)).status).toBe('settled');
      expect(await status(send('DELETE', path, {}))).toBe(200);
      expect((await entryOf(january)).reductions).toEqual([]);
      expect(
        (await history())
          .filter((entry) => entry.subjectType === 'rent_reduction')
          .map(
            (entry) => `${String(entry.action)}:${String(entry.amountAfter)}`,
          )
          .sort(),
      ).toEqual(['added:10000', 'changed:50000', 'removed:null']);
    });
  });

  describe('deleting expected rent', () => {
    it('is refused while allocations or reductions remain', async () => {
      const january = await expected(JANUARY);

      const february = await expected(FEBRUARY);

      await receipt(100, [{ amount: 100, expectedRentId: january }]);
      await reduce(february, { amount: 100, explanation: 'Obras' });

      expect(await code(send('DELETE', `/expected-rents/${january}`, {}))).toBe(
        'RENT_HAS_ACTIVITY',
      );
      expect(
        await code(send('DELETE', `/expected-rents/${february}`, {})),
      ).toBe('RENT_HAS_ACTIVITY');
    });

    it('keeps the period of a deleted entry until it is restored', async () => {
      const march = await expected(MARCH);

      expect(await status(send('DELETE', `/expected-rents/${march}`, {}))).toBe(
        204,
      );

      const after = await ledger();

      expect(after.expectedRents).toEqual([]);
      expect(after.deletedPeriods).toEqual([
        {
          endDate: '2026-03-31',
          expectedRentId: march,
          startDate: '2026-03-01',
        },
      ]);
      expect(await code(addExpected(MARCH))).toBe('RENT_PERIOD_DELETED');
      expect(
        await code(send('PATCH', `/expected-rents/${march}`, { amount: 1 })),
      ).toBe('NOT_FOUND');
      expect(
        await status(
          send('POST', `/deleted-items/expected_rent/${march}/restore`, {}),
        ),
      ).toBe(204);
      expect(await entryOf(march)).toMatchObject({
        amount: RENT,
        status: 'open',
      });
      expect((await ledger()).deletedPeriods).toEqual([]);
    });

    it('leaves only the period after the purge, and blocks it until it is re-enabled', async () => {
      const march = await expected(MARCH);

      const period = { periodEnd: '2026-03-31', periodStart: '2026-03-01' };

      const path = `/contracts/${contractId}/rent/suppressed-periods/re-enable`;

      await send('DELETE', `/expected-rents/${march}`, {});
      await purgeAfterRecovery();

      expect(await rows('SELECT id FROM expected_rents')).toEqual([]);
      expect(await rows('SELECT id FROM rent_history')).toEqual([]);
      expect(await rows('SELECT * FROM rent_period_suppressions')).toEqual([
        {
          account_id: owner.accountId,
          contract_id: contractId,
          created_at: expect.any(String),
          period_end: '2026-03-31',
          period_start: '2026-03-01',
        },
      ]);
      expect((await ledger()).suppressedPeriods).toEqual([
        { endDate: '2026-03-31', startDate: '2026-03-01' },
      ]);
      expect(await code(addExpected(MARCH))).toBe('RENT_PERIOD_SUPPRESSED');
      expect(
        await status(
          send('POST', path, { ...period, periodStart: '2026-03-02' }),
        ),
      ).toBe(404);

      const reenabled = await send('POST', path, period);

      expect(reenabled.status).toBe(200);
      expect((await data<Ledger>(reenabled)).suppressedPeriods).toEqual([]);
      expect((await ledger()).expectedRents).toEqual([]);

      await expected(MARCH);
    });
  });

  describe('contracts with rent records', () => {
    it('cannot return to draft or be cancelled, even with only a deleted record', async () => {
      const future = await contract(YEAR_2027);

      const entry = await expected(MARCH_2027, future);

      const back = `/contracts/${future}/return-to-draft`;

      expect(await code(send('POST', back, {}))).toBe('CONTRACT_HAS_PAYMENTS');
      expect(await code(send('POST', `/contracts/${future}/cancel`, {}))).toBe(
        'CONTRACT_HAS_PAYMENTS',
      );

      await send('DELETE', `/expected-rents/${entry}`, {});

      expect(await code(send('POST', back, {}))).toBe('CONTRACT_HAS_PAYMENTS');

      await purgeAfterRecovery();

      expect(await status(send('POST', back, {}))).toBe(200);
    });

    it('removes the suppressed periods when the contract itself is purged', async () => {
      const future = await contract(YEAR_2027);

      const entry = await expected(MARCH_2027, future);

      await send('DELETE', `/expected-rents/${entry}`, {});
      await purgeAfterRecovery();
      await send('POST', `/contracts/${future}/return-to-draft`, {});
      await send('DELETE', `/contracts/${future}`, {});
      await purgeAfterRecovery();

      expect(await rows('SELECT * FROM rent_period_suppressions')).toEqual([]);
      expect(await rows('SELECT contract_id FROM rent_ledgers')).toEqual([]);
      expect(await rows('SELECT id FROM contracts')).toEqual([
        { id: contractId },
      ]);
    });
  });

  describe('access', () => {
    it('lets a viewer of payments read and nothing else', async () => {
      const january = await expected(JANUARY);

      await join({
        payments: 'viewer',
        properties: 'no_access',
        tenants: 'no_access',
      });

      const seen = await ledger(guest);

      expect(seen.expectedRents).toHaveLength(1);
      expect(seen.contract).toMatchObject({
        property: { id: houseId, name: null },
        signers: [{ id: anaId, name: null }],
      });
      expect(await status(addExpected(FEBRUARY, contractId, guest))).toBe(403);
      expect(
        await status(
          send('PATCH', `/expected-rents/${january}`, { amount: 1 }, guest),
        ),
      ).toBe(403);
      expect(
        await status(send('DELETE', `/expected-rents/${january}`, {}, guest)),
      ).toBe(403);
      expect(await status(addReceipt(1, [], guest))).toBe(403);
    });

    it('hides everything from a member without access to payments', async () => {
      await join({ contracts: 'editor', payments: 'no_access' });

      expect(await status(get(`/contracts/${contractId}/rent`, guest))).toBe(
        403,
      );
      expect(await status(get('/rent', guest))).toBe(403);
      expect(
        await status(get(`/contracts/${contractId}/rent/history`, guest)),
      ).toBe(403);
    });

    it('keeps the records of an account away from other accounts', async () => {
      const january = await expected(JANUARY);

      expect(await status(get(`/contracts/${contractId}/rent`, outsider))).toBe(
        404,
      );
      expect(
        await status(
          send(
            'PATCH',
            `/expected-rents/${january}`,
            { amount: 1 },
            outsider,
            outsider,
          ),
        ),
      ).toBe(404);
      expect(
        await status(addExpected(FEBRUARY, contractId, outsider, outsider)),
      ).toBe(404);
      expect((await entryOf(january)).amount).toBe(RENT);
    });

    it('lists the signed contracts with their balances', async () => {
      const january = await expected(JANUARY);

      await receipt(20_000, [{ amount: 20_000, expectedRentId: january }]);
      await contract(YEAR_2027, false);

      const overview = await data<
        { contract: { id: string }; summary: Record<string, number> }[]
      >(get('/rent'));

      expect(overview).toHaveLength(1);
      expect(overview[0].contract.id).toBe(contractId);
      expect(overview[0].summary).toMatchObject({
        outstandingAmount: 30_000,
        overdueAmount: 30_000,
        receivedAmount: 20_000,
      });
    });

    it('writes an activity entry in the payments area for each change', async () => {
      const january = await expected(JANUARY);

      await reduce(january, { amount: 100, explanation: 'Obras' });

      expect(
        await rows(
          "SELECT action, resource_type, resource_id FROM activity_logs WHERE area = 'payments' ORDER BY rowid",
        ),
      ).toEqual([
        {
          action: 'created',
          resource_id: january,
          resource_type: 'expected_rent',
        },
        {
          action: 'reduction_added',
          resource_id: january,
          resource_type: 'expected_rent',
        },
      ]);
    });
  });
});
