import {
  EXPENSE_AMOUNT_MAXIMUM,
  EXPENSE_DESCRIPTION_MAXIMUM_LENGTH,
  HttpHeaderEnum,
  SecondsPerEnum,
} from '@rent-hub/contracts';
import { beforeEach, describe, expect, it } from 'vitest';

import type { SqlDatabase } from './infrastructure/sql/sql-database.ts';
import { createUser, signIn } from './testing/account-helpers.ts';
import type { TestUser } from './testing/account-helpers.ts';
import { createHarness, createMemoryDatabase } from './testing/auth-harness.ts';
import type { Harness } from './testing/auth-harness.ts';
import {
  CLIENT_ADDRESS,
  EXPENSE_REQUEST_KEY,
  TEST_APP_ORIGIN,
  TEST_BASE_URL,
} from './testing/fixtures.ts';

const RECOVERY = 30 * SecondsPerEnum.DAY;
const KEY_RETENTION = 24 * SecondsPerEnum.HOUR;
const OTHER_KEY = 'expense-key-0000002';
const HOUSE = {
  address: 'Rua das Flores',
  locality: 'Lisboa',
  name: 'Casa Alfama',
  postalCode: '1100-123',
};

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

interface Json {
  data: Data;
  error: { code: string; details?: { fields: unknown[] } };
}

interface ListJson {
  data: Data[];
  page: { nextCursor: string | null };
  totals: { amount: number; byCategory: Record<string, number>; count: number };
}

describe('expenses', () => {
  let database: SqlDatabase;
  let harness: Harness;
  let owner: TestUser;
  let guest: TestUser;
  let outsider: TestUser;
  let houseId: string;
  let garageId: string;

  function path(suffix: string, account: TestUser = owner): string {
    return `/accounts/${account.accountId}${suffix}`;
  }

  function send(
    method: string,
    suffix: string,
    body?: unknown,
    user: TestUser = owner,
    idempotencyKey?: string,
  ): Promise<Response> {
    return harness.send(method, path(suffix), body, {
      cookie: user.cookie,
      idempotencyKey,
    });
  }

  function get(suffix: string, user: TestUser = owner): Promise<Response> {
    return harness.get(path(suffix), user.cookie);
  }

  async function data(response: Response | Promise<Response>): Promise<Data> {
    const json: Json = await (await response).json();

    return json.data;
  }

  async function code(response: Response | Promise<Response>): Promise<string> {
    const json: Json = await (await response).json();

    return json.error.code;
  }

  async function fields(response: Response): Promise<unknown[] | undefined> {
    const json: Json = await response.json();

    expect(response.status).toBe(422);

    return json.error.details?.fields;
  }

  async function created(suffix: string, body: unknown): Promise<Data> {
    const response = await send('POST', suffix, body);

    expect(response.status).toBe(201);

    return data(response);
  }

  function record(
    body: unknown = CONDOMINIUM,
    propertyId: string = houseId,
    user: TestUser = owner,
    key?: string,
  ): Promise<Response> {
    return send('POST', `/properties/${propertyId}/expenses`, body, user, key);
  }

  async function recorded(
    changes: Record<string, unknown> = {},
    propertyId: string = houseId,
  ): Promise<Data> {
    const response = await record({ ...CONDOMINIUM, ...changes }, propertyId);

    expect(response.status).toBe(201);

    return data(response);
  }

  async function list(suffix = '', user: TestUser = owner): Promise<ListJson> {
    const response = await get(`/expenses${suffix}`, user);

    expect(response.status).toBe(200);

    return response.json();
  }

  async function descriptions(suffix: string): Promise<unknown[]> {
    return (await list(suffix)).data.map((expense) => expense.description);
  }

  async function remove(
    suffix: string,
    user: TestUser = owner,
  ): Promise<number> {
    return (await send('DELETE', suffix, undefined, user)).status;
  }

  function restore(
    resourceType: string,
    id: string,
    user: TestUser = owner,
  ): Promise<Response> {
    return send(
      'POST',
      `/deleted-items/${resourceType}/${id}/restore`,
      undefined,
      user,
    );
  }

  async function join(access: Record<string, string>): Promise<void> {
    await harness.post(
      path('/invitations'),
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

  function upload(
    expenseId: string,
    user: TestUser = owner,
  ): Promise<Response> {
    const query = new URLSearchParams({
      recordId: expenseId,
      recordType: 'expense',
    });

    return harness.handler(
      new Request(`${TEST_BASE_URL}${path('/documents')}?${query.toString()}`, {
        body: new TextEncoder().encode('%PDF-1.7\nfatura'),
        headers: {
          'content-type': 'application/pdf',
          cookie: user.cookie,
          origin: TEST_APP_ORIGIN,
          [HttpHeaderEnum.DOCUMENT_NAME]: encodeURIComponent('Fatura.pdf'),
        },
        method: 'POST',
      }),
      { clientAddress: CLIENT_ADDRESS },
    );
  }

  beforeEach(async () => {
    database = createMemoryDatabase();

    harness = createHarness(database, undefined, {
      malwareScanner: { scan: () => Promise.resolve('clean') },
    });

    owner = await createUser(harness, 'owner@example.com', '203.0.113.20');
    guest = await createUser(harness, 'guest@example.com', '203.0.113.21');

    outsider = await createUser(
      harness,
      'outsider@example.com',
      '203.0.113.22',
    );

    houseId = (await created('/properties', HOUSE)).id;

    garageId = (await created('/properties', { ...HOUSE, name: 'Garagem' })).id;
  });

  describe('recording', () => {
    it('records an expense of a property in euros', async () => {
      const expense = await recorded();

      expect(expense).toEqual({
        ...CONDOMINIUM,
        createdAt: harness.now().toISOString(),
        currency: 'EUR',
        id: expense.id,
        propertyId: houseId,
        updatedAt: harness.now().toISOString(),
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
      expect(past.createdAt).toBe(harness.now().toISOString());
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

      await send('POST', `/properties/${garageId}/archive`);

      const archived = await record(CONDOMINIUM, garageId);

      expect(archived.status).toBe(409);
      expect(await code(archived)).toBe('ARCHIVED');

      await send('POST', `/properties/${garageId}/unarchive`);

      expect((await record(CONDOMINIUM, garageId)).status).toBe(201);

      const emptyId = (await created('/properties', HOUSE)).id;

      expect(await remove(`/properties/${emptyId}`)).toBe(204);
      expect((await record(CONDOMINIUM, emptyId)).status).toBe(404);
    });

    it('requires the origin of the website', async () => {
      const response = await harness.post(
        path(`/properties/${houseId}/expenses`),
        CONDOMINIUM,
        { cookie: owner.cookie, origin: 'https://elsewhere.example' },
      );

      expect(response.status).toBe(403);
      expect((await list()).data).toEqual([]);
    });
  });

  describe('request keys', () => {
    it('records one expense when the same request arrives twice', async () => {
      const first = await data(
        record(CONDOMINIUM, houseId, owner, EXPENSE_REQUEST_KEY),
      );

      harness.advance(SecondsPerEnum.HOUR);

      const again = await record(
        CONDOMINIUM,
        houseId,
        owner,
        EXPENSE_REQUEST_KEY,
      );

      expect(again.status).toBe(201);
      expect(await data(again)).toEqual(first);
      expect((await list()).totals.count).toBe(1);
    });

    it('refuses the same key for a different request', async () => {
      await record(CONDOMINIUM, houseId, owner, EXPENSE_REQUEST_KEY);

      for (const [body, propertyId] of [
        [{ ...CONDOMINIUM, amount: 4_501 }, houseId],
        [CONDOMINIUM, garageId],
      ] as const) {
        const response = await record(
          body,
          propertyId,
          owner,
          EXPENSE_REQUEST_KEY,
        );

        expect(response.status).toBe(409);
        expect(await code(response)).toBe('IDEMPOTENCY_KEY_REUSED');
      }

      expect((await list()).totals.count).toBe(1);
    });

    it('records the same expense again under another key or without one', async () => {
      await record(CONDOMINIUM, houseId, owner, EXPENSE_REQUEST_KEY);
      await record(CONDOMINIUM, houseId, owner, OTHER_KEY);
      await record(CONDOMINIUM);

      expect((await list()).totals.count).toBe(3);
    });

    it('forgets a key after a day', async () => {
      const first = await data(
        record(CONDOMINIUM, houseId, owner, EXPENSE_REQUEST_KEY),
      );

      harness.advance(KEY_RETENTION - 1);

      expect(
        (await data(record(CONDOMINIUM, houseId, owner, EXPENSE_REQUEST_KEY)))
          .id,
      ).toBe(first.id);

      harness.advance(2);
      owner.cookie = await signIn(harness, owner);

      const later = await record(
        { ...CONDOMINIUM, amount: 9_900 },
        houseId,
        owner,
        EXPENSE_REQUEST_KEY,
      );

      expect(later.status).toBe(201);
      expect((await data(later)).id).not.toBe(first.id);
      expect((await list()).totals).toMatchObject({ amount: 14_400, count: 2 });
    });

    it('does not record again when the first expense was deleted since', async () => {
      const first = await data(
        record(CONDOMINIUM, houseId, owner, EXPENSE_REQUEST_KEY),
      );

      expect(await remove(`/expenses/${first.id}`)).toBe(204);

      expect(
        (await data(record(CONDOMINIUM, houseId, owner, EXPENSE_REQUEST_KEY)))
          .id,
      ).toBe(first.id);

      expect((await list()).data).toEqual([]);
    });

    it('keeps keys apart between accounts and refuses a malformed key', async () => {
      await record(CONDOMINIUM, houseId, owner, EXPENSE_REQUEST_KEY);

      const theirs = await harness.post(path('/properties', outsider), HOUSE, {
        cookie: outsider.cookie,
      });

      const response = await harness.post(
        path(`/properties/${(await data(theirs)).id}/expenses`, outsider),
        { ...CONDOMINIUM, amount: 1 },
        { cookie: outsider.cookie, idempotencyKey: EXPENSE_REQUEST_KEY },
      );

      expect(response.status).toBe(201);

      expect((await record(CONDOMINIUM, houseId, owner, 'short')).status).toBe(
        400,
      );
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
        garageId,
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
      expect(await descriptions(`?propertyId=${garageId}`)).toEqual([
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
        `?propertyId=${houseId}&category=condominium&from=2026-04-01`,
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
        `/properties/${houseId}/expenses?category=taxes`,
      );

      const body: ListJson = await response.json();

      expect(body.data.map((expense) => expense.description)).toEqual(['IMI']);
      expect(body.totals.amount).toBe(12_000);

      expect((await get('/properties/missing/expenses')).status).toBe(404);

      expect(
        (await get(`/properties/${houseId}/expenses?propertyId=${garageId}`))
          .status,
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

      harness.advance(SecondsPerEnum.HOUR);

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
        updatedAt: harness.now().toISOString(),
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
            propertyId: garageId,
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

      await send('POST', `/properties/${houseId}/archive`);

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
          parent: { resourceId: houseId, resourceType: 'property' },
          resourceId: expense.id,
          resourceType: 'expense',
        },
      ]);

      expect((await restore('expense', expense.id)).status).toBe(204);
      expect(await data(get(expensePath))).toEqual(expense);

      await remove(expensePath);
      harness.advance(RECOVERY + 1);
      owner.cookie = await signIn(harness, owner);

      expect(await harness.purgeExpired()).toMatchObject({
        failed: 0,
        purged: 1,
      });

      expect((await restore('expense', expense.id)).status).toBe(404);

      expect(
        await database.query({
          sql: 'SELECT id FROM expenses',
          values: [],
        }),
      ).toEqual([]);
    });

    it('keeps a property with expenses from being deleted', async () => {
      const expense = await recorded();

      const blocked = await send('DELETE', `/properties/${houseId}`);

      expect(blocked.status).toBe(409);
      expect(await code(blocked)).toBe('RETAINED_HISTORY');

      // Archiving stays possible: it is what the refusal asks for.
      expect(
        (await send('POST', `/properties/${houseId}/archive`)).status,
      ).toBe(200);

      await send('POST', `/properties/${houseId}/unarchive`);
      await remove(`/expenses/${expense.id}`);

      expect(await remove(`/properties/${houseId}`)).toBe(204);
    });

    it('restores the property before its expense and purges the expense first', async () => {
      const expense = await recorded();

      await remove(`/expenses/${expense.id}`);
      await remove(`/properties/${houseId}`);

      const early = await restore('expense', expense.id);

      expect(early.status).toBe(409);
      expect(await code(early)).toBe('PARENT_DELETED');

      expect((await restore('property', houseId)).status).toBe(204);
      expect((await restore('expense', expense.id)).status).toBe(204);
      expect((await list()).totals.count).toBe(1);

      await remove(`/expenses/${expense.id}`);
      await remove(`/properties/${houseId}`);
      harness.advance(RECOVERY + 1);

      expect(await harness.purgeExpired()).toMatchObject({
        failed: 0,
        purged: 2,
      });
    });
  });

  describe('documents of an expense', () => {
    it('attaches a document to an expense and blocks its deletion', async () => {
      const expense = await recorded();

      const uploaded = await upload(expense.id);

      expect(uploaded.status).toBe(201);

      const document = await data(uploaded);

      expect(document).toMatchObject({
        recordId: expense.id,
        recordType: 'expense',
      });

      const listed: { data: Data[] } = await (
        await get(`/documents?recordType=expense&recordId=${expense.id}`)
      ).json();

      expect(listed.data).toEqual([document]);

      const blocked = await send('DELETE', `/expenses/${expense.id}`);

      expect(blocked.status).toBe(409);
      expect(await code(blocked)).toBe('DOCUMENTS_ATTACHED');

      expect(await remove(`/documents/${document.id}`)).toBe(204);
      expect(await remove(`/expenses/${expense.id}`)).toBe(204);

      // The expense comes back before its document.
      const early = await restore('document', document.id);

      expect(await code(early)).toBe('PARENT_DELETED');
      expect((await restore('expense', expense.id)).status).toBe(204);
      expect((await restore('document', document.id)).status).toBe(204);
    });

    it('refuses an expense that is missing, deleted, or of another account', async () => {
      const expense = await recorded();

      const theirs = await harness.post(path('/properties', outsider), HOUSE, {
        cookie: outsider.cookie,
      });

      const foreign = await data(
        harness.post(
          path(`/properties/${(await data(theirs)).id}/expenses`, outsider),
          CONDOMINIUM,
          { cookie: outsider.cookie },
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

      expect((await upload(expense.id, guest)).status).toBe(403);

      const document = await data(upload(expense.id));

      expect((await get(`/documents/${document.id}`, guest)).status).toBe(404);

      const visible: { data: Data[] } = await (
        await get('/documents', guest)
      ).json();

      expect(visible.data).toEqual([]);
    });
  });

  describe('access', () => {
    it('lets a viewer read and refuses every change', async () => {
      const expense = await recorded();

      await join({ expenses: 'viewer', properties: 'no_access' });

      expect(await data(get(`/expenses/${expense.id}`, guest))).toEqual(
        expense,
      );
      expect((await list('', guest)).totals.count).toBe(1);

      expect((await get(`/properties/${houseId}/expenses`, guest)).status).toBe(
        200,
      );

      expect((await record(CONDOMINIUM, houseId, guest)).status).toBe(403);

      expect(
        (await send('PATCH', `/expenses/${expense.id}`, { amount: 1 }, guest))
          .status,
      ).toBe(403);

      expect(await remove(`/expenses/${expense.id}`, guest)).toBe(403);
      expect(await data(get(`/expenses/${expense.id}`))).toEqual(expense);
    });

    it('lets an editor record, change, delete, and restore', async () => {
      await join({ expenses: 'editor', properties: 'no_access' });

      const response = await record(CONDOMINIUM, houseId, guest);

      expect(response.status).toBe(201);

      const expense = await data(response);

      expect(
        (await send('PATCH', `/expenses/${expense.id}`, { amount: 1 }, guest))
          .status,
      ).toBe(200);

      expect(await remove(`/expenses/${expense.id}`, guest)).toBe(204);
      expect((await restore('expense', expense.id, guest)).status).toBe(204);
    });

    it('shows nothing to a member without access to expenses', async () => {
      const expense = await recorded();

      await join({
        documents: 'editor',
        expenses: 'no_access',
        payments: 'editor',
        properties: 'editor',
      });

      expect((await get('/expenses', guest)).status).toBe(403);
      expect((await get(`/expenses/${expense.id}`, guest)).status).toBe(403);

      expect((await get(`/properties/${houseId}/expenses`, guest)).status).toBe(
        403,
      );

      expect((await record(CONDOMINIUM, houseId, guest)).status).toBe(403);
      expect(await remove(`/expenses/${expense.id}`, guest)).toBe(403);

      await remove(`/expenses/${expense.id}`);

      expect((await restore('expense', expense.id, guest)).status).toBe(404);
    });

    it('keeps accounts apart', async () => {
      const expense = await recorded();

      const outside = (suffix: string): string =>
        `/accounts/${owner.accountId}${suffix}`;

      expect(
        (await harness.get(outside('/expenses'), outsider.cookie)).status,
      ).toBe(404);

      expect(
        (await harness.get(outside(`/expenses/${expense.id}`), outsider.cookie))
          .status,
      ).toBe(404);

      // The expense of one account is not reachable through another account's path.
      for (const method of ['GET', 'PATCH', 'DELETE']) {
        const response = await harness.send(
          method,
          path(`/expenses/${expense.id}`, outsider),
          method === 'PATCH' ? { amount: 1 } : undefined,
          { cookie: outsider.cookie },
        );

        expect(response.status).toBe(404);
      }

      const crossed = await harness.post(
        path(`/properties/${houseId}/expenses`, outsider),
        CONDOMINIUM,
        { cookie: outsider.cookie },
      );

      expect(crossed.status).toBe(404);
      expect(await data(get(`/expenses/${expense.id}`))).toEqual(expense);
      expect((await list()).totals.count).toBe(1);
    });

    it('requires a signed-in user', async () => {
      expect((await harness.get(path('/expenses'))).status).toBe(401);
    });
  });

  it('records each change in the activity of the expenses area', async () => {
    const expense = await recorded();

    // Entries of the same instant have no order of their own.
    harness.advance(1);
    await send('PATCH', `/expenses/${expense.id}`, { amount: 1 });
    harness.advance(1);
    await remove(`/expenses/${expense.id}`);
    harness.advance(1);
    await restore('expense', expense.id);

    const activity: { data: Record<string, unknown>[] } = await (
      await get('/activity')
    ).json();

    const actions = activity.data
      .filter((entry) => entry.resourceType === 'expense')
      .map((entry) => [entry.action, entry.area, entry.resourceId]);

    expect(actions).toEqual([
      ['restored', 'expenses', expense.id],
      ['deleted', 'expenses', expense.id],
      ['updated', 'expenses', expense.id],
      ['created', 'expenses', expense.id],
    ]);
  });
});
