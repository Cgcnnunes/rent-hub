import {
  MAINTENANCE_DESCRIPTION_MAXIMUM_LENGTH,
  MAINTENANCE_ESTIMATE_MAXIMUM,
  MAINTENANCE_TITLE_MAXIMUM_LENGTH,
} from '@rent-hub/contracts';
import { beforeEach, describe, expect, it } from 'vitest';

import {
  TEST_HOUSE,
  describePropertyRecordRules,
  usePropertyTest,
} from './testing/index.ts';
import type { PropertySetup, TestUser } from './testing/index.ts';

const LEAK = {
  description: 'Pinga por baixo do lava-loiça',
  estimatedAmount: 15_000,
  plannedDate: '2026-03-12',
  reportedDate: '2026-03-10',
  title: 'Fuga na cozinha',
};

const PLUMBER = {
  amount: 12_000,
  category: 'maintenance',
  description: 'Canalizador',
  expenseDate: '2026-03-12',
};

type Data = Record<string, unknown> & { id: string };

interface Json {
  data: Data;
  error: { code: string; details?: { fields: unknown[] } };
}

interface ListJson {
  data: Data[];
  page: { nextCursor: string | null };
}

describe('maintenance', () => {
  const propertyTest = usePropertyTest();

  // The people and properties of the current test.
  let given: PropertySetup;

  const {
    activity,
    code,
    created,
    data,
    get,
    join,
    path,
    remove,
    restore,
    send,
    uploadPdf,
    purgeAfterRecovery,
  } = propertyTest.api;

  async function fields(
    response: Response | Promise<Response>,
  ): Promise<unknown[] | undefined> {
    const answered = await response;

    const json: Json = await answered.json();

    expect(answered.status).toBe(422);

    return json.error.details?.fields;
  }

  function record(
    body: unknown = LEAK,
    propertyId: string = given.houseId,
    user: TestUser = given.owner,
  ): Promise<Response> {
    return send('POST', `/properties/${propertyId}/maintenance`, body, user);
  }

  function recorded(
    changes: Record<string, unknown> = {},
    propertyId: string = given.houseId,
  ): Promise<Data> {
    return created(`/properties/${propertyId}/maintenance`, {
      ...LEAK,
      ...changes,
    });
  }

  function expense(
    changes: Record<string, unknown> = {},
    propertyId: string = given.houseId,
  ): Promise<Data> {
    return created(`/properties/${propertyId}/expenses`, {
      ...PLUMBER,
      ...changes,
    });
  }

  function change(
    maintenanceId: string,
    changes: unknown,
    user: TestUser = given.owner,
  ): Promise<Response> {
    return send('PATCH', `/maintenance/${maintenanceId}`, changes, user);
  }

  function link(
    maintenanceId: string,
    expenseId: string,
    user: TestUser = given.owner,
  ): Promise<Response> {
    return send(
      'PUT',
      `/maintenance/${maintenanceId}/expenses/${expenseId}`,
      undefined,
      user,
    );
  }

  function unlink(maintenanceId: string, expenseId: string): Promise<Response> {
    return send(
      'DELETE',
      `/maintenance/${maintenanceId}/expenses/${expenseId}`,
    );
  }

  async function list(
    suffix = '',
    user: TestUser = given.owner,
  ): Promise<ListJson> {
    const response = await get(`/maintenance${suffix}`, user);

    expect(response.status).toBe(200);

    return response.json();
  }

  async function titles(suffix = ''): Promise<unknown[]> {
    return (await list(suffix)).data.map((entry) => entry.title);
  }

  function upload(
    maintenanceId: string,
    user: TestUser = given.owner,
  ): Promise<Response> {
    return uploadPdf(
      { recordId: maintenanceId, recordType: 'maintenance' },
      { content: '%PDF-1.7\norçamento', name: 'Orçamento.pdf' },
      user,
    );
  }

  beforeEach(() => {
    given = propertyTest.setup();
  });

  describePropertyRecordRules({
    ...propertyTest,
    collection: '/maintenance',
    recorded: () => recorded(),
    resourceType: 'maintenance',
  });

  describe('recording', () => {
    it('records an open request of a property with no costs yet', async () => {
      const response = await record();

      expect(response.status).toBe(201);

      const request = await data(response);

      expect(request).toMatchObject({
        ...LEAK,
        actualAmount: 0,
        completedDate: null,
        currency: 'EUR',
        expenses: [],
        propertyId: given.houseId,
        status: 'open',
      });

      expect(await data(get(`/maintenance/${request.id}`))).toEqual(request);
    });

    it('needs only a title and a reported date', async () => {
      const request = await data(
        record({
          currency: 'EUR',
          reportedDate: '2026-03-10',
          title: ' Pintura ',
        }),
      );

      expect(request).toMatchObject({
        description: null,
        estimatedAmount: null,
        plannedDate: null,
        title: 'Pintura',
      });
    });

    it('records work that is already in progress, completed, or cancelled', async () => {
      expect(await recorded({ status: 'in_progress' })).toMatchObject({
        status: 'in_progress',
      });

      expect(
        await recorded({ completedDate: '2026-03-10', status: 'completed' }),
      ).toMatchObject({ completedDate: '2026-03-10', status: 'completed' });

      expect(await recorded({ status: 'cancelled' })).toMatchObject({
        completedDate: null,
        status: 'cancelled',
      });
    });

    it('accepts the longest texts and the largest estimate', async () => {
      const request = await recorded({
        description: 'd'.repeat(MAINTENANCE_DESCRIPTION_MAXIMUM_LENGTH),
        estimatedAmount: MAINTENANCE_ESTIMATE_MAXIMUM,
        title: 't'.repeat(MAINTENANCE_TITLE_MAXIMUM_LENGTH),
      });

      expect(request.estimatedAmount).toBe(MAINTENANCE_ESTIMATE_MAXIMUM);
    });

    it('refuses missing and invalid values, naming each field', async () => {
      expect(await fields(record({}))).toEqual([
        { code: 'REQUIRED', field: 'title' },
        { code: 'REQUIRED', field: 'reportedDate' },
      ]);

      expect(
        await fields(
          record({
            completedDate: 'ontem',
            currency: 'USD',
            description: 'd'.repeat(MAINTENANCE_DESCRIPTION_MAXIMUM_LENGTH + 1),
            estimatedAmount: 0,
            notes: 'x',
            plannedDate: '2026-02-30',
            reportedDate: '10/03/2026',
            status: 'done',
            title: 't'.repeat(MAINTENANCE_TITLE_MAXIMUM_LENGTH + 1),
          }),
        ),
      ).toEqual([
        { code: 'UNKNOWN_FIELD', field: 'notes' },
        { code: 'INVALID', field: 'title' },
        { code: 'INVALID', field: 'reportedDate' },
        { code: 'INVALID', field: 'description' },
        { code: 'INVALID', field: 'plannedDate' },
        { code: 'INVALID', field: 'estimatedAmount' },
        { code: 'INVALID', field: 'currency' },
        { code: 'INVALID', field: 'status' },
        { code: 'INVALID', field: 'completedDate' },
      ]);

      for (const estimatedAmount of [
        -1,
        10.5,
        '100',
        MAINTENANCE_ESTIMATE_MAXIMUM + 1,
      ]) {
        expect(await fields(record({ ...LEAK, estimatedAmount }))).toEqual([
          { code: 'INVALID', field: 'estimatedAmount' },
        ]);
      }

      expect((await list()).data).toEqual([]);
    });

    it('refuses dates that do not fit the reported date or the status', async () => {
      expect(
        await fields(record({ ...LEAK, plannedDate: '2026-03-09' })),
      ).toEqual([{ code: 'INVALID', field: 'plannedDate' }]);

      expect(await fields(record({ ...LEAK, status: 'completed' }))).toEqual([
        { code: 'REQUIRED', field: 'completedDate' },
      ]);

      expect(
        await fields(record({ ...LEAK, completedDate: '2026-03-11' })),
      ).toEqual([{ code: 'INVALID', field: 'completedDate' }]);

      expect(
        await fields(
          record({ ...LEAK, completedDate: '2026-03-09', status: 'completed' }),
        ),
      ).toEqual([{ code: 'INVALID', field: 'completedDate' }]);
    });

    it('refuses a property that does not exist, was deleted, or is archived', async () => {
      expect((await record(LEAK, 'missing')).status).toBe(404);

      await send('POST', `/properties/${given.garageId}/archive`);

      const archived = await record(LEAK, given.garageId);

      expect(archived.status).toBe(409);
      expect(await code(archived)).toBe('ARCHIVED');

      await remove(`/properties/${given.houseId}`);

      expect((await record()).status).toBe(404);
    });

    it('requires the origin of the website', async () => {
      const response = await given.harness.send(
        'POST',
        path(`/properties/${given.houseId}/maintenance`),
        LEAK,
        { cookie: given.owner.cookie, origin: 'https://elsewhere.example' },
      );

      expect(response.status).toBe(403);
      expect(await code(response)).toBe('ORIGIN_NOT_ALLOWED');
    });
  });

  describe('status changes', () => {
    it('moves between open and in progress, completes, and reopens', async () => {
      const request = await recorded();

      expect(
        await data(change(request.id, { status: 'in_progress' })),
      ).toMatchObject({ completedDate: null, status: 'in_progress' });

      expect(await data(change(request.id, { status: 'open' }))).toMatchObject({
        status: 'open',
      });

      expect(
        await data(
          change(request.id, {
            completedDate: '2026-03-15',
            status: 'completed',
          }),
        ),
      ).toMatchObject({ completedDate: '2026-03-15', status: 'completed' });

      // Reopening makes it open again and takes the completion date away.
      expect(await data(change(request.id, { status: 'open' }))).toMatchObject({
        completedDate: null,
        status: 'open',
      });
    });

    it('cancels from open and from in progress, and reopens a cancelled record', async () => {
      const first = await recorded();

      const second = await recorded({ status: 'in_progress' });

      for (const request of [first, second]) {
        expect(
          await data(change(request.id, { status: 'cancelled' })),
        ).toMatchObject({ status: 'cancelled' });
      }

      expect(await data(change(first.id, { status: 'open' }))).toMatchObject({
        status: 'open',
      });
    });

    it('lets a completed or cancelled record only be reopened', async () => {
      const completed = await recorded({
        completedDate: '2026-03-15',
        status: 'completed',
      });

      const cancelled = await recorded({ status: 'cancelled' });

      const refused: [string, unknown][] = [
        [completed.id, { status: 'in_progress' }],
        [completed.id, { status: 'cancelled' }],
        [cancelled.id, { status: 'in_progress' }],
        [cancelled.id, { completedDate: '2026-03-15', status: 'completed' }],
      ];

      for (const [id, changes] of refused) {
        const response = await change(id, changes);

        expect(response.status).toBe(409);
        expect(await code(response)).toBe('INVALID_STATUS_CHANGE');
      }

      expect(await data(get(`/maintenance/${completed.id}`))).toEqual(
        completed,
      );
    });

    it('needs a completion date to complete, not before the reported date', async () => {
      const request = await recorded();

      expect(await fields(change(request.id, { status: 'completed' }))).toEqual(
        [{ code: 'REQUIRED', field: 'completedDate' }],
      );

      expect(
        await fields(
          change(request.id, {
            completedDate: '2026-03-09',
            status: 'completed',
          }),
        ),
      ).toEqual([{ code: 'INVALID', field: 'completedDate' }]);

      expect(
        await fields(change(request.id, { completedDate: '2026-03-15' })),
      ).toEqual([{ code: 'INVALID', field: 'completedDate' }]);

      expect(await data(get(`/maintenance/${request.id}`))).toEqual(request);
    });

    it('corrects the completion date of a completed record and keeps it on other changes', async () => {
      const request = await recorded({
        completedDate: '2026-03-15',
        status: 'completed',
      });

      expect(
        await data(change(request.id, { completedDate: '2026-03-16' })),
      ).toMatchObject({ completedDate: '2026-03-16', status: 'completed' });

      expect(
        await data(change(request.id, { title: 'Fuga reparada' })),
      ).toMatchObject({ completedDate: '2026-03-16', status: 'completed' });

      expect(await fields(change(request.id, { completedDate: null }))).toEqual(
        [{ code: 'REQUIRED', field: 'completedDate' }],
      );
    });
  });

  describe('listing', () => {
    beforeEach(async () => {
      await recorded({ reportedDate: '2026-01-05', title: 'Caldeira' });

      await recorded(
        {
          plannedDate: null,
          reportedDate: '2026-02-01',
          status: 'in_progress',
          title: 'Portão',
        },
        given.garageId,
      );

      await recorded({ title: 'Fuga' });
    });

    it('lists the newest reported date first', async () => {
      const listed = await list();

      expect(listed.data.map((entry) => entry.title)).toEqual([
        'Fuga',
        'Portão',
        'Caldeira',
      ]);
      expect(listed.page).toEqual({ nextCursor: null });
    });

    it('filters by status and by property', async () => {
      expect(await titles('?status=open')).toEqual(['Fuga', 'Caldeira']);
      expect(await titles('?status=in_progress')).toEqual(['Portão']);
      expect(await titles('?status=completed')).toEqual([]);
      expect(await titles(`?propertyId=${given.garageId}`)).toEqual(['Portão']);
      expect(await titles(`?propertyId=${given.houseId}&status=open`)).toEqual([
        'Fuga',
        'Caldeira',
      ]);
    });

    it('lists the records of one property under the property', async () => {
      const house: ListJson = await (
        await get(`/properties/${given.houseId}/maintenance`)
      ).json();

      expect(house.data.map((entry) => entry.title)).toEqual([
        'Fuga',
        'Caldeira',
      ]);

      const open: ListJson = await (
        await get(`/properties/${given.garageId}/maintenance?status=open`)
      ).json();

      expect(open.data).toEqual([]);

      expect((await get('/properties/missing/maintenance')).status).toBe(404);
    });

    it('refuses filters it does not know or cannot read', async () => {
      for (const query of [
        '?status=done',
        '?status=open&status=completed',
        '?from=2026-01-01',
        '?propertyId=not%20valid',
      ]) {
        expect((await get(`/maintenance${query}`)).status).toBe(400);
      }

      expect(
        (
          await get(
            `/properties/${given.houseId}/maintenance?propertyId=${given.houseId}`,
          )
        ).status,
      ).toBe(400);
    });

    it('finds nothing for a property of another account', async () => {
      const theirs = await data(
        given.harness.post(path('/properties', given.outsider), TEST_HOUSE, {
          cookie: given.outsider.cookie,
        }),
      );

      expect(await titles(`?propertyId=${theirs.id}`)).toEqual([]);
    });
  });

  describe('changing', () => {
    it('changes only the fields that are sent', async () => {
      const request = await recorded();

      given.harness.advance(60);

      const changed = await data(
        change(request.id, { estimatedAmount: 18_000, title: ' Fuga grande ' }),
      );

      expect(changed).toMatchObject({
        ...LEAK,
        estimatedAmount: 18_000,
        title: 'Fuga grande',
      });
      expect(changed.updatedAt).not.toBe(request.updatedAt);
      expect(changed.createdAt).toBe(request.createdAt);

      expect(
        await data(
          change(request.id, {
            description: null,
            estimatedAmount: null,
            plannedDate: null,
          }),
        ),
      ).toMatchObject({
        description: null,
        estimatedAmount: null,
        plannedDate: null,
        title: 'Fuga grande',
      });
    });

    it('refuses invalid changes and leaves the record as it was', async () => {
      const request = await recorded();

      expect(await fields(change(request.id, {}))).toEqual([
        { code: 'REQUIRED', field: 'body' },
      ]);

      expect(
        await fields(change(request.id, { reportedDate: null, title: '  ' })),
      ).toEqual([
        { code: 'REQUIRED', field: 'title' },
        { code: 'REQUIRED', field: 'reportedDate' },
      ]);

      expect(await fields(change(request.id, { status: null }))).toEqual([
        { code: 'REQUIRED', field: 'status' },
      ]);

      // Moving the reported date past the planned date leaves the planned date wrong.
      expect(
        await fields(change(request.id, { reportedDate: '2026-03-13' })),
      ).toEqual([{ code: 'INVALID', field: 'plannedDate' }]);

      expect(
        await fields(change(request.id, { propertyId: given.garageId })),
      ).toEqual([{ code: 'UNKNOWN_FIELD', field: 'propertyId' }]);

      expect(await data(get(`/maintenance/${request.id}`))).toEqual(request);
      expect((await change('missing', { title: 'x' })).status).toBe(404);
    });

    it('still changes and deletes a record of an archived property', async () => {
      const request = await recorded();

      await send('POST', `/properties/${given.houseId}/archive`);

      const completed = await change(request.id, {
        completedDate: '2026-03-20',
        status: 'completed',
      });

      expect(completed.status).toBe(200);
      expect(await remove(`/maintenance/${request.id}`)).toBe(204);
    });
  });

  describe('actual costs', () => {
    it('links expenses of the same property and adds them up apart from the estimate', async () => {
      const request = await recorded();

      const plumber = await expense();

      const parts = await expense({
        amount: 3_050,
        description: 'Peças',
        expenseDate: '2026-03-13',
      });

      expect(await data(link(request.id, plumber.id))).toMatchObject({
        actualAmount: 12_000,
        estimatedAmount: 15_000,
        expenses: [plumber],
      });

      // Linking it again changes nothing.
      expect((await link(request.id, plumber.id)).status).toBe(200);

      expect(await data(link(request.id, parts.id))).toMatchObject({
        actualAmount: 15_050,
        expenses: [parts, plumber],
      });

      const [listed] = (await list()).data;

      expect(listed).toMatchObject({
        actualAmount: 15_050,
        expenses: [parts, plumber],
      });

      // The expenses are counted once: their own list has the same two and nothing more.
      const totals: { totals: { amount: number; count: number } } = await (
        await get('/expenses')
      ).json();

      expect(totals.totals).toMatchObject({ amount: 15_050, count: 2 });
    });

    it('refuses an expense of another property or of another record', async () => {
      const request = await recorded();

      const other = await recorded({ title: 'Caldeira' });

      const elsewhere = await expense({}, given.garageId);

      const plumber = await expense();

      const wrongProperty = await link(request.id, elsewhere.id);

      expect(wrongProperty.status).toBe(409);
      expect(await code(wrongProperty)).toBe('EXPENSE_OTHER_PROPERTY');

      await link(request.id, plumber.id);

      const taken = await link(other.id, plumber.id);

      expect(taken.status).toBe(409);
      expect(await code(taken)).toBe('EXPENSE_ALREADY_LINKED');

      expect(await data(get(`/maintenance/${other.id}`))).toMatchObject({
        actualAmount: 0,
        expenses: [],
      });
    });

    it('refuses an expense or a record that is missing, deleted, or of another account', async () => {
      const request = await recorded();

      const plumber = await expense();

      const deleted = await expense();

      await remove(`/expenses/${deleted.id}`);

      const theirProperty = await data(
        given.harness.post(path('/properties', given.outsider), TEST_HOUSE, {
          cookie: given.outsider.cookie,
        }),
      );

      const theirs = await data(
        given.harness.post(
          path(`/properties/${theirProperty.id}/expenses`, given.outsider),
          PLUMBER,
          { cookie: given.outsider.cookie },
        ),
      );

      for (const expenseId of ['missing', deleted.id, theirs.id]) {
        expect((await link(request.id, expenseId)).status).toBe(404);
      }

      expect((await link('missing', plumber.id)).status).toBe(404);

      await remove(`/maintenance/${request.id}`);

      expect((await link(request.id, plumber.id)).status).toBe(404);
    });

    it('unlinks an expense and leaves the expense as it is', async () => {
      const request = await recorded();

      const plumber = await expense();

      await link(request.id, plumber.id);

      expect(await data(unlink(request.id, plumber.id))).toMatchObject({
        actualAmount: 0,
        expenses: [],
      });

      expect((await unlink(request.id, plumber.id)).status).toBe(404);
      expect(await data(get(`/expenses/${plumber.id}`))).toEqual(plumber);

      // Once free, the expense can be the cost of another record.
      const other = await recorded({ title: 'Caldeira' });

      expect((await link(other.id, plumber.id)).status).toBe(200);
    });

    it('hides a deleted expense, shows it again when restored, and forgets it when purged', async () => {
      const request = await recorded();

      const plumber = await expense();

      await link(request.id, plumber.id);
      await remove(`/expenses/${plumber.id}`);

      expect(await data(get(`/maintenance/${request.id}`))).toMatchObject({
        actualAmount: 0,
        expenses: [],
      });

      await restore('expense', plumber.id);

      expect(await data(get(`/maintenance/${request.id}`))).toMatchObject({
        actualAmount: 12_000,
      });

      await remove(`/expenses/${plumber.id}`);
      expect(await purgeAfterRecovery()).toMatchObject({
        failed: 0,
        purged: 1,
      });

      expect(
        await given.database.query({
          sql: 'SELECT expense_id FROM maintenance_expenses',
          values: [],
        }),
      ).toEqual([]);
    });

    it('keeps the costs from a member who cannot read expenses', async () => {
      const request = await recorded();

      const plumber = await expense();

      await link(request.id, plumber.id);
      await join({ expenses: 'no_access', maintenance: 'editor' });

      const hidden = { actualAmount: null, expenses: null };

      expect(
        await data(get(`/maintenance/${request.id}`, given.guest)),
      ).toMatchObject(hidden);
      expect((await list('', given.guest)).data).toMatchObject([hidden]);

      expect(
        await data(change(request.id, { title: 'Fuga' }, given.guest)),
      ).toMatchObject(hidden);

      expect((await link(request.id, plumber.id, given.guest)).status).toBe(
        403,
      );

      expect(
        (
          await send(
            'DELETE',
            `/maintenance/${request.id}/expenses/${plumber.id}`,
            undefined,
            given.guest,
          )
        ).status,
      ).toBe(403);
    });

    it('lets a maintenance editor who only reads expenses link them', async () => {
      const request = await recorded();

      const plumber = await expense();

      await join({ expenses: 'viewer', maintenance: 'editor' });

      expect(
        await data(link(request.id, plumber.id, given.guest)),
      ).toMatchObject({
        actualAmount: 12_000,
      });
    });
  });

  describe('deleting and restoring', () => {
    it('hides a deleted record, restores it with its costs, and purges it after the recovery time', async () => {
      const request = await recorded();

      const plumber = await expense();

      const linked = await data(link(request.id, plumber.id));

      const recordPath = `/maintenance/${request.id}`;

      expect(await remove(recordPath)).toBe(204);
      expect(await remove(recordPath)).toBe(404);
      expect((await get(recordPath)).status).toBe(404);
      expect((await change(request.id, { title: 'x' })).status).toBe(404);
      expect((await list()).data).toEqual([]);

      const deleted: { data: Record<string, unknown>[] } = await (
        await get('/deleted-items')
      ).json();

      expect(deleted.data).toMatchObject([
        {
          area: 'maintenance',
          label: 'Fuga na cozinha',
          parent: { resourceId: given.houseId, resourceType: 'property' },
          resourceId: request.id,
          resourceType: 'maintenance',
        },
      ]);

      expect((await restore('maintenance', request.id)).status).toBe(204);
      expect(await data(get(recordPath))).toEqual(linked);

      await remove(recordPath);
      expect(await purgeAfterRecovery()).toMatchObject({
        failed: 0,
        purged: 1,
      });

      expect((await restore('maintenance', request.id)).status).toBe(404);

      for (const table of ['maintenance', 'maintenance_expenses']) {
        expect(
          await given.database.query({
            sql: `SELECT 1 FROM ${table}`,
            values: [],
          }),
        ).toEqual([]);
      }

      // The expense was never part of the deletion.
      expect(await data(get(`/expenses/${plumber.id}`))).toEqual(plumber);
    });
  });

  describe('documents of a maintenance record', () => {
    it('refuses a record that is missing or deleted', async () => {
      const request = await recorded();

      await remove(`/maintenance/${request.id}`);

      for (const maintenanceId of ['missing', request.id]) {
        expect(await fields(upload(maintenanceId))).toEqual([
          { code: 'NOT_FOUND', field: 'recordId' },
        ]);
      }
    });

    it('needs access to both maintenance and documents', async () => {
      const request = await recorded();

      await join({ documents: 'editor', maintenance: 'no_access' });

      expect((await upload(request.id, given.guest)).status).toBe(403);

      const document = await data(upload(request.id));

      expect((await get(`/documents/${document.id}`, given.guest)).status).toBe(
        404,
      );
    });
  });

  describe('access', () => {
    it('lets a viewer read and refuses every change', async () => {
      const request = await recorded();

      await join({ maintenance: 'viewer', properties: 'no_access' });

      expect(
        await data(get(`/maintenance/${request.id}`, given.guest)),
      ).toMatchObject({ id: request.id, title: 'Fuga na cozinha' });
      expect((await list('', given.guest)).data).toHaveLength(1);

      expect(
        (await get(`/properties/${given.houseId}/maintenance`, given.guest))
          .status,
      ).toBe(200);

      expect((await record(LEAK, given.houseId, given.guest)).status).toBe(403);
      expect(
        (await change(request.id, { title: 'x' }, given.guest)).status,
      ).toBe(403);
      expect(await remove(`/maintenance/${request.id}`, given.guest)).toBe(403);
      expect(await data(get(`/maintenance/${request.id}`))).toEqual(request);
    });

    it('lets an editor record, change, delete, and restore', async () => {
      await join({ maintenance: 'editor', properties: 'no_access' });

      const response = await record(LEAK, given.houseId, given.guest);

      expect(response.status).toBe(201);

      const request = await data(response);

      expect(
        (await change(request.id, { status: 'in_progress' }, given.guest))
          .status,
      ).toBe(200);

      expect(await remove(`/maintenance/${request.id}`, given.guest)).toBe(204);
      expect(
        (await restore('maintenance', request.id, given.guest)).status,
      ).toBe(204);
    });

    it('shows nothing to a member without access to maintenance', async () => {
      const request = await recorded();

      await join({
        expenses: 'editor',
        maintenance: 'no_access',
        properties: 'editor',
      });

      expect((await get('/maintenance', given.guest)).status).toBe(403);
      expect(
        (await get(`/maintenance/${request.id}`, given.guest)).status,
      ).toBe(403);

      expect(
        (await get(`/properties/${given.houseId}/maintenance`, given.guest))
          .status,
      ).toBe(403);

      expect((await record(LEAK, given.houseId, given.guest)).status).toBe(403);
      expect(await remove(`/maintenance/${request.id}`, given.guest)).toBe(403);

      await remove(`/maintenance/${request.id}`);

      expect(
        (await restore('maintenance', request.id, given.guest)).status,
      ).toBe(404);
    });

    it('keeps accounts apart', async () => {
      const request = await recorded();

      expect(
        (await given.harness.get(path('/maintenance'), given.outsider.cookie))
          .status,
      ).toBe(404);

      // The record of one account is not reachable through another account's path.
      for (const method of ['GET', 'PATCH', 'DELETE']) {
        const response = await given.harness.send(
          method,
          path(`/maintenance/${request.id}`, given.outsider),
          method === 'PATCH' ? { title: 'x' } : undefined,
          { cookie: given.outsider.cookie },
        );

        expect(response.status).toBe(404);
      }

      const crossed = await given.harness.post(
        path(`/properties/${given.houseId}/maintenance`, given.outsider),
        LEAK,
        { cookie: given.outsider.cookie },
      );

      expect(crossed.status).toBe(404);
      expect(await data(get(`/maintenance/${request.id}`))).toEqual(request);
    });
  });

  it('records each change in the activity of the maintenance area', async () => {
    const request = await recorded();

    const plumber = await expense();

    // Entries of the same instant have no order of their own.
    given.harness.advance(1);
    await change(request.id, { status: 'in_progress' });
    given.harness.advance(1);
    await link(request.id, plumber.id);
    given.harness.advance(1);
    await unlink(request.id, plumber.id);
    given.harness.advance(1);
    await remove(`/maintenance/${request.id}`);
    given.harness.advance(1);
    await restore('maintenance', request.id);

    const actions = (await activity('maintenance')).map((entry) => [
      entry.action,
      entry.area,
      entry.resourceId,
    ]);

    expect(actions).toEqual([
      ['restored', 'maintenance', request.id],
      ['deleted', 'maintenance', request.id],
      ['expense_unlinked', 'maintenance', request.id],
      ['expense_linked', 'maintenance', request.id],
      ['updated', 'maintenance', request.id],
      ['created', 'maintenance', request.id],
    ]);
  });
});
