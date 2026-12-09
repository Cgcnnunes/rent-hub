import {
  EXPENSE_AMOUNT_MAXIMUM,
  EXPENSE_DESCRIPTION_MAXIMUM_LENGTH,
  SecondsPerEnum,
} from '@rent-hub/contracts';
import { beforeEach, describe, expect, it } from 'vitest';

import {
  EXPENSE_REQUEST_KEY,
  TEST_HOUSE,
  describePropertyRecordRules,
  signIn,
  usePropertyTest,
} from './testing/index.ts';
import type { PropertySetup, TestUser } from './testing/index.ts';

const KEY_RETENTION = 24 * SecondsPerEnum.HOUR;
const OTHER_KEY = 'expense-key-0000002';

const CONDOMINIUM = {
  amount: 4_500,
  category: 'condominium',
  description: 'Quota de março',
  expenseDate: '2026-03-05',
};

const NO_TOTALS = {
  condominium: 0,
  insurance: 0,
  maintenance: 0,
  other: 0,
  taxes: 0,
  utilities: 0,
};

type Data = Record<string, unknown> & { id: string };

interface ListJson {
  data: Data[];
  page: { nextCursor: string | null };
  totals: { amount: number; byCategory: Record<string, number>; count: number };
}

describe('expenses', () => {
  const propertyTest = usePropertyTest();

  // The people and properties of the current test.
  let given: PropertySetup;

  const {
    activity,
    code,
    created,
    data,
    fields,
    get,
    join,
    path,
    remove,
    restore,
    send,
    uploadPdf,
    purgeAfterRecovery,
  } = propertyTest.api;

  function record(
    body: unknown = CONDOMINIUM,
    propertyId: string = given.houseId,
    user: TestUser = given.owner,
    key?: string,
  ): Promise<Response> {
    return send('POST', `/properties/${propertyId}/expenses`, body, user, key);
  }

  async function recorded(
    changes: Record<string, unknown> = {},
    propertyId: string = given.houseId,
  ): Promise<Data> {
    const response = await record({ ...CONDOMINIUM, ...changes }, propertyId);

    expect(response.status).toBe(201);

    return data(response);
  }

  async function list(
    suffix = '',
    user: TestUser = given.owner,
  ): Promise<ListJson> {
    const response = await get(`/expenses${suffix}`, user);

    expect(response.status).toBe(200);

    return response.json();
  }

  async function descriptions(suffix: string): Promise<unknown[]> {
    return (await list(suffix)).data.map((expense) => expense.description);
  }

  function upload(
    expenseId: string,
    user: TestUser = given.owner,
  ): Promise<Response> {
    return uploadPdf(
      { recordId: expenseId, recordType: 'expense' },
      { content: '%PDF-1.7\nfatura', name: 'Fatura.pdf' },
      user,
    );
  }

  beforeEach(() => {
    given = propertyTest.setup();
  });

  describePropertyRecordRules({
    ...propertyTest,
    collection: '/expenses',
    recorded: () => recorded(),
    resourceType: 'expense',
  });

  describe('recording', () => {
    it('records an expense of a property in euros', async () => {
      const expense = await recorded();

      expect(expense).toEqual({
        ...CONDOMINIUM,
        createdAt: given.harness.now().toISOString(),
        currency: 'EUR',
        id: expense.id,
        propertyId: given.houseId,
        updatedAt: given.harness.now().toISOString(),
      });

      expect(await data(get(`/expenses/${expense.id}`))).toEqual(expense);
    });

    it('needs no description and accepts euros stated in the request', async () => {
      const response = await record({
        amount: 1,
        category: 'other',
        currency: 'EUR',
        expenseDate: '2026-03-05',
      });

      expect(response.status).toBe(201);
      expect((await data(response)).description).toBeNull();
    });

    it('accepts an expense date far from the day it is entered', async () => {
      // The expense date is what the landlord says, not when it was typed in or paid.
      const past = await recorded({ expenseDate: '2024-02-29' });

      const future = await recorded({ expenseDate: '2027-01-15' });

      expect(past.expenseDate).toBe('2024-02-29');
      expect(future.expenseDate).toBe('2027-01-15');
      expect(past.createdAt).toBe(given.harness.now().toISOString());
    });

    it('accepts the largest amount and the longest description', async () => {
      const expense = await recorded({
        amount: EXPENSE_AMOUNT_MAXIMUM,
        description: 'a'.repeat(EXPENSE_DESCRIPTION_MAXIMUM_LENGTH),
      });

      expect(expense.amount).toBe(EXPENSE_AMOUNT_MAXIMUM);
    });

    it('refuses missing and invalid values, naming each field', async () => {
      expect(await fields(await record({}))).toEqual([
        { code: 'REQUIRED', field: 'amount' },
        { code: 'REQUIRED', field: 'category' },
        { code: 'REQUIRED', field: 'expenseDate' },
      ]);

      expect(
        await fields(
          await record({
            amount: 45.5,
            category: 'cleaning',
            currency: 'USD',
            description: 'a'.repeat(EXPENSE_DESCRIPTION_MAXIMUM_LENGTH + 1),
            expenseDate: '2026-02-30',
            paidDate: '2026-03-01',
          }),
        ),
      ).toEqual([
        { code: 'UNKNOWN_FIELD', field: 'paidDate' },
        { code: 'INVALID', field: 'amount' },
        { code: 'INVALID', field: 'category' },
        { code: 'INVALID', field: 'expenseDate' },
        { code: 'INVALID', field: 'description' },
        { code: 'INVALID', field: 'currency' },
      ]);

      for (const amount of [0, -100, EXPENSE_AMOUNT_MAXIMUM + 1, '4500']) {
        expect(await fields(await record({ ...CONDOMINIUM, amount }))).toEqual([
          { code: 'INVALID', field: 'amount' },
        ]);
      }

      expect((await list()).data).toEqual([]);
    });

    it('refuses a property that does not exist, was deleted, or is archived', async () => {
      expect((await record(CONDOMINIUM, 'missing')).status).toBe(404);

      await send('POST', `/properties/${given.garageId}/archive`);

      const archived = await record(CONDOMINIUM, given.garageId);

      expect(archived.status).toBe(409);
      expect(await code(archived)).toBe('ARCHIVED');

      await send('POST', `/properties/${given.garageId}/unarchive`);

      expect((await record(CONDOMINIUM, given.garageId)).status).toBe(201);

      const emptyId = (await created('/properties', TEST_HOUSE)).id;

      expect(await remove(`/properties/${emptyId}`)).toBe(204);
      expect((await record(CONDOMINIUM, emptyId)).status).toBe(404);
    });

    it('requires the origin of the website', async () => {
      const response = await given.harness.post(
        path(`/properties/${given.houseId}/expenses`),
        CONDOMINIUM,
        { cookie: given.owner.cookie, origin: 'https://elsewhere.example' },
      );

      expect(response.status).toBe(403);
      expect((await list()).data).toEqual([]);
    });
  });

  describe('request keys', () => {
    it('records one expense when the same request arrives twice', async () => {
      const first = await data(
        record(CONDOMINIUM, given.houseId, given.owner, EXPENSE_REQUEST_KEY),
      );

      given.harness.advance(SecondsPerEnum.HOUR);

      const again = await record(
        CONDOMINIUM,
        given.houseId,
        given.owner,
        EXPENSE_REQUEST_KEY,
      );

      expect(again.status).toBe(201);
      expect(await data(again)).toEqual(first);
      expect((await list()).totals.count).toBe(1);
    });

    it('refuses the same key for a different request', async () => {
      await record(
        CONDOMINIUM,
        given.houseId,
        given.owner,
        EXPENSE_REQUEST_KEY,
      );

      for (const [body, propertyId] of [
        [{ ...CONDOMINIUM, amount: 4_501 }, given.houseId],
        [CONDOMINIUM, given.garageId],
      ] as const) {
        const response = await record(
          body,
          propertyId,
          given.owner,
          EXPENSE_REQUEST_KEY,
        );

        expect(response.status).toBe(409);
        expect(await code(response)).toBe('IDEMPOTENCY_KEY_REUSED');
      }

      expect((await list()).totals.count).toBe(1);
    });

    it('records the same expense again under another key or without one', async () => {
      await record(
        CONDOMINIUM,
        given.houseId,
        given.owner,
        EXPENSE_REQUEST_KEY,
      );
      await record(CONDOMINIUM, given.houseId, given.owner, OTHER_KEY);
      await record(CONDOMINIUM);

      expect((await list()).totals.count).toBe(3);
    });

    it('forgets a key after a day', async () => {
      const first = await data(
        record(CONDOMINIUM, given.houseId, given.owner, EXPENSE_REQUEST_KEY),
      );

      given.harness.advance(KEY_RETENTION - 1);

      expect(
        (
          await data(
            record(
              CONDOMINIUM,
              given.houseId,
              given.owner,
              EXPENSE_REQUEST_KEY,
            ),
          )
        ).id,
      ).toBe(first.id);

      given.harness.advance(2);
      given.owner.cookie = await signIn(given.harness, given.owner);

      const later = await record(
        { ...CONDOMINIUM, amount: 9_900 },
        given.houseId,
        given.owner,
        EXPENSE_REQUEST_KEY,
      );

      expect(later.status).toBe(201);
      expect((await data(later)).id).not.toBe(first.id);
      expect((await list()).totals).toMatchObject({ amount: 14_400, count: 2 });
    });

    it('does not record again when the first expense was deleted since', async () => {
      const first = await data(
        record(CONDOMINIUM, given.houseId, given.owner, EXPENSE_REQUEST_KEY),
      );

      expect(await remove(`/expenses/${first.id}`)).toBe(204);

      expect(
        (
          await data(
            record(
              CONDOMINIUM,
              given.houseId,
              given.owner,
              EXPENSE_REQUEST_KEY,
            ),
          )
        ).id,
      ).toBe(first.id);

      expect((await list()).data).toEqual([]);
    });

    it('keeps keys apart between accounts and refuses a malformed key', async () => {
      await record(
        CONDOMINIUM,
        given.houseId,
        given.owner,
        EXPENSE_REQUEST_KEY,
      );

      const theirs = await given.harness.post(
        path('/properties', given.outsider),
        TEST_HOUSE,
        {
          cookie: given.outsider.cookie,
        },
      );

      const response = await given.harness.post(
        path(`/properties/${(await data(theirs)).id}/expenses`, given.outsider),
        { ...CONDOMINIUM, amount: 1 },
        { cookie: given.outsider.cookie, idempotencyKey: EXPENSE_REQUEST_KEY },
      );

      expect(response.status).toBe(201);

      expect(
        (await record(CONDOMINIUM, given.houseId, given.owner, 'short')).status,
      ).toBe(400);
    });
  });

  describe('listing and totals', () => {
    beforeEach(async () => {
      await recorded();

      await recorded({
        amount: 12_000,
        category: 'taxes',
        description: 'IMI',
        expenseDate: '2026-04-30',
      });

      await recorded({
        amount: 3_000,
        category: 'condominium',
        description: 'Quota de abril',
        expenseDate: '2026-04-05',
      });

      await recorded(
        {
          amount: 8_000,
          category: 'insurance',
          description: 'Seguro da garagem',
          expenseDate: '2025-12-31',
        },
        given.garageId,
      );
    });

    it('lists the newest expense date first with totals by category', async () => {
      const all = await list();

      expect(all.data.map((expense) => expense.description)).toEqual([
        'IMI',
        'Quota de abril',
        'Quota de março',
        'Seguro da garagem',
      ]);

      expect(all.page).toEqual({ nextCursor: null });

      expect(all.totals).toEqual({
        amount: 27_500,
        byCategory: {
          ...NO_TOTALS,
          condominium: 7_500,
          insurance: 8_000,
          taxes: 12_000,
        },
        count: 4,
      });
    });

    it('filters by property, category, and expense dates, ends included', async () => {
      expect(await descriptions(`?propertyId=${given.garageId}`)).toEqual([
        'Seguro da garagem',
      ]);

      expect(await descriptions('?category=condominium')).toEqual([
        'Quota de abril',
        'Quota de março',
      ]);

      expect(await descriptions('?from=2026-03-05&to=2026-04-05')).toEqual([
        'Quota de abril',
        'Quota de março',
      ]);

      expect(await descriptions('?from=2026-04-06')).toEqual(['IMI']);
      expect(await descriptions('?to=2025-12-31')).toEqual([
        'Seguro da garagem',
      ]);

      const filtered = await list(
        `?propertyId=${given.houseId}&category=condominium&from=2026-04-01`,
      );

      expect(filtered.totals).toEqual({
        amount: 3_000,
        byCategory: { ...NO_TOTALS, condominium: 3_000 },
        count: 1,
      });
    });

    it('groups by the expense date, not by the day it was entered', async () => {
      // Every expense above was entered on the same day, in March 2026.
      const december = await list('?from=2025-12-01&to=2025-12-31');

      expect(december.totals).toMatchObject({ amount: 8_000, count: 1 });

      const march = await list('?from=2026-03-01&to=2026-03-31');

      expect(march.totals).toMatchObject({ amount: 4_500, count: 1 });
    });

    it('lists the expenses of one property under the property', async () => {
      const response = await get(
        `/properties/${given.houseId}/expenses?category=taxes`,
      );

      const body: ListJson = await response.json();

      expect(body.data.map((expense) => expense.description)).toEqual(['IMI']);
      expect(body.totals.amount).toBe(12_000);

      expect((await get('/properties/missing/expenses')).status).toBe(404);

      expect(
        (
          await get(
            `/properties/${given.houseId}/expenses?propertyId=${given.garageId}`,
          )
        ).status,
      ).toBe(400);
    });

    it('refuses filters it does not know or cannot read', async () => {
      for (const query of [
        '?year=2026',
        '?category=cleaning',
        '?from=2026-13-01',
        '?to=yesterday',
        '?from=2026-04-02&to=2026-04-01',
        '?category=taxes&category=other',
        '?propertyId=not%20an%20id',
      ]) {
        expect((await get(`/expenses${query}`)).status).toBe(400);
      }
    });

    it('finds nothing for a property of another account', async () => {
      expect((await list('?propertyId=unknown')).totals.count).toBe(0);
    });
  });

  describe('changing', () => {
    it('changes only the fields that are sent', async () => {
      const expense = await recorded();

      given.harness.advance(SecondsPerEnum.HOUR);

      const changed = await data(
        send('PATCH', `/expenses/${expense.id}`, {
          amount: 5_000,
          expenseDate: '2026-03-06',
        }),
      );

      expect(changed).toEqual({
        ...expense,
        amount: 5_000,
        expenseDate: '2026-03-06',
        updatedAt: given.harness.now().toISOString(),
      });

      const cleared = await data(
        send('PATCH', `/expenses/${expense.id}`, {
          category: 'other',
          description: null,
        }),
      );

      expect(cleared).toMatchObject({
        amount: 5_000,
        category: 'other',
        description: null,
      });
    });

    it('refuses invalid changes and leaves the expense as it was', async () => {
      const expense = await recorded();

      const expensePath = `/expenses/${expense.id}`;

      expect(await fields(await send('PATCH', expensePath, {}))).toEqual([
        { code: 'REQUIRED', field: 'body' },
      ]);

      expect(
        await fields(
          await send('PATCH', expensePath, {
            amount: null,
            category: '',
            propertyId: given.garageId,
          }),
        ),
      ).toEqual([
        { code: 'UNKNOWN_FIELD', field: 'propertyId' },
        { code: 'REQUIRED', field: 'amount' },
        { code: 'REQUIRED', field: 'category' },
      ]);

      expect(await data(get(expensePath))).toEqual(expense);
    });

    it('still corrects and deletes an expense of an archived property', async () => {
      const expense = await recorded();

      await send('POST', `/properties/${given.houseId}/archive`);

      const changed = await send('PATCH', `/expenses/${expense.id}`, {
        amount: 100,
      });

      expect(changed.status).toBe(200);
      expect(await remove(`/expenses/${expense.id}`)).toBe(204);
    });
  });

  describe('deleting and restoring', () => {
    it('hides a deleted expense, restores it, and purges it after the recovery time', async () => {
      const expense = await recorded();

      const expensePath = `/expenses/${expense.id}`;

      expect(await remove(expensePath)).toBe(204);
      expect(await remove(expensePath)).toBe(404);
      expect((await get(expensePath)).status).toBe(404);
      expect((await send('PATCH', expensePath, { amount: 1 })).status).toBe(
        404,
      );
      expect((await list()).totals).toMatchObject({ amount: 0, count: 0 });

      const deleted: { data: Record<string, unknown>[] } = await (
        await get('/deleted-items')
      ).json();

      expect(deleted.data).toMatchObject([
        {
          area: 'expenses',
          label: 'Quota de março',
          parent: { resourceId: given.houseId, resourceType: 'property' },
          resourceId: expense.id,
          resourceType: 'expense',
        },
      ]);

      expect((await restore('expense', expense.id)).status).toBe(204);
      expect(await data(get(expensePath))).toEqual(expense);

      await remove(expensePath);
      expect(await purgeAfterRecovery()).toMatchObject({
        failed: 0,
        purged: 1,
      });

      expect((await restore('expense', expense.id)).status).toBe(404);

      expect(
        await given.database.query({
          sql: 'SELECT id FROM expenses',
          values: [],
        }),
      ).toEqual([]);
    });
  });

  describe('documents of an expense', () => {
    it('refuses an expense that is missing, deleted, or of another account', async () => {
      const expense = await recorded();

      const theirs = await given.harness.post(
        path('/properties', given.outsider),
        TEST_HOUSE,
        {
          cookie: given.outsider.cookie,
        },
      );

      const foreign = await data(
        given.harness.post(
          path(
            `/properties/${(await data(theirs)).id}/expenses`,
            given.outsider,
          ),
          CONDOMINIUM,
          { cookie: given.outsider.cookie },
        ),
      );

      await remove(`/expenses/${expense.id}`);

      for (const expenseId of ['missing', expense.id, foreign.id]) {
        expect(await fields(await upload(expenseId))).toEqual([
          { code: 'NOT_FOUND', field: 'recordId' },
        ]);
      }
    });

    it('needs access to both expenses and documents', async () => {
      const expense = await recorded();

      await join({
        documents: 'editor',
        expenses: 'no_access',
        properties: 'viewer',
      });

      expect((await upload(expense.id, given.guest)).status).toBe(403);

      const document = await data(upload(expense.id));

      expect((await get(`/documents/${document.id}`, given.guest)).status).toBe(
        404,
      );

      const visible: { data: Data[] } = await (
        await get('/documents', given.guest)
      ).json();

      expect(visible.data).toEqual([]);
    });
  });

  describe('access', () => {
    it('lets a viewer read and refuses every change', async () => {
      const expense = await recorded();

      await join({ expenses: 'viewer', properties: 'no_access' });

      expect(await data(get(`/expenses/${expense.id}`, given.guest))).toEqual(
        expense,
      );
      expect((await list('', given.guest)).totals.count).toBe(1);

      expect(
        (await get(`/properties/${given.houseId}/expenses`, given.guest))
          .status,
      ).toBe(200);

      expect(
        (await record(CONDOMINIUM, given.houseId, given.guest)).status,
      ).toBe(403);

      expect(
        (
          await send(
            'PATCH',
            `/expenses/${expense.id}`,
            { amount: 1 },
            given.guest,
          )
        ).status,
      ).toBe(403);

      expect(await remove(`/expenses/${expense.id}`, given.guest)).toBe(403);
      expect(await data(get(`/expenses/${expense.id}`))).toEqual(expense);
    });

    it('lets an editor record, change, delete, and restore', async () => {
      await join({ expenses: 'editor', properties: 'no_access' });

      const response = await record(CONDOMINIUM, given.houseId, given.guest);

      expect(response.status).toBe(201);

      const expense = await data(response);

      expect(
        (
          await send(
            'PATCH',
            `/expenses/${expense.id}`,
            { amount: 1 },
            given.guest,
          )
        ).status,
      ).toBe(200);

      expect(await remove(`/expenses/${expense.id}`, given.guest)).toBe(204);
      expect((await restore('expense', expense.id, given.guest)).status).toBe(
        204,
      );
    });

    it('shows nothing to a member without access to expenses', async () => {
      const expense = await recorded();

      await join({
        documents: 'editor',
        expenses: 'no_access',
        payments: 'editor',
        properties: 'editor',
      });

      expect((await get('/expenses', given.guest)).status).toBe(403);
      expect((await get(`/expenses/${expense.id}`, given.guest)).status).toBe(
        403,
      );

      expect(
        (await get(`/properties/${given.houseId}/expenses`, given.guest))
          .status,
      ).toBe(403);

      expect(
        (await record(CONDOMINIUM, given.houseId, given.guest)).status,
      ).toBe(403);
      expect(await remove(`/expenses/${expense.id}`, given.guest)).toBe(403);

      await remove(`/expenses/${expense.id}`);

      expect((await restore('expense', expense.id, given.guest)).status).toBe(
        404,
      );
    });

    it('keeps accounts apart', async () => {
      const expense = await recorded();

      const outside = (suffix: string): string =>
        `/accounts/${given.owner.accountId}${suffix}`;

      expect(
        (await given.harness.get(outside('/expenses'), given.outsider.cookie))
          .status,
      ).toBe(404);

      expect(
        (
          await given.harness.get(
            outside(`/expenses/${expense.id}`),
            given.outsider.cookie,
          )
        ).status,
      ).toBe(404);

      // The expense of one account is not reachable through another account's path.
      for (const method of ['GET', 'PATCH', 'DELETE']) {
        const response = await given.harness.send(
          method,
          path(`/expenses/${expense.id}`, given.outsider),
          method === 'PATCH' ? { amount: 1 } : undefined,
          { cookie: given.outsider.cookie },
        );

        expect(response.status).toBe(404);
      }

      const crossed = await given.harness.post(
        path(`/properties/${given.houseId}/expenses`, given.outsider),
        CONDOMINIUM,
        { cookie: given.outsider.cookie },
      );

      expect(crossed.status).toBe(404);
      expect(await data(get(`/expenses/${expense.id}`))).toEqual(expense);
      expect((await list()).totals.count).toBe(1);
    });
  });

  it('records each change in the activity of the expenses area', async () => {
    const expense = await recorded();

    // Entries of the same instant have no order of their own.
    given.harness.advance(1);
    await send('PATCH', `/expenses/${expense.id}`, { amount: 1 });
    given.harness.advance(1);
    await remove(`/expenses/${expense.id}`);
    given.harness.advance(1);
    await restore('expense', expense.id);

    const actions = (await activity('expense')).map((entry) => [
      entry.action,
      entry.area,
      entry.resourceId,
    ]);

    expect(actions).toEqual([
      ['restored', 'expenses', expense.id],
      ['deleted', 'expenses', expense.id],
      ['updated', 'expenses', expense.id],
      ['created', 'expenses', expense.id],
    ]);
  });
});
