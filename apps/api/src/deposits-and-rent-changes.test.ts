import { beforeEach, describe, expect, it } from 'vitest';
import { MONTHS_PER_YEAR, SecondsPerEnum } from '@rent-hub/contracts';

import type { SqlDatabase } from './infrastructure/sql/sql-database.ts';
import { createUser, signIn } from './testing/account-helpers.ts';
import type { TestUser } from './testing/account-helpers.ts';
import { createHarness, createMemoryDatabase } from './testing/auth-harness.ts';
import type { Harness } from './testing/auth-harness.ts';
import {
  DEPOSIT,
  NEW_RENT,
  RENT,
  RENT_REQUEST_KEY,
} from './testing/fixtures.ts';

const RECOVERY = 30 * SecondsPerEnum.DAY;
const MONTHLY = { amount: RENT, dueDay: 8, frequency: 'monthly' };
const YEAR_2027 = { endDate: '2027-12-31', startDate: '2027-01-01' };
const RECEIVED = { amount: DEPOSIT, date: '2026-01-02', kind: 'received' };
const FROM_JUNE = { effectiveDate: '2026-06-01', newAmount: NEW_RENT };

interface Movement {
  amount: number;
  date: string;
  explanation: string | null;
  id: string;
  kind: string;
}

interface Entry {
  amount: number;
  id: string;
  periodStart: string;
}

interface Change {
  appliedAt: string | null;
  cancelledAt: string | null;
  effectiveDate: string;
  id: string;
  newAmount: number;
  previousAmount: number | null;
  status: string;
}

interface Ledger {
  deposit: {
    agreedAmount: number | null;
    balance: number;
    deductedAmount: number;
    movements: Movement[];
    receivedAmount: number;
    returnedAmount: number;
  };
  expectedRents: Entry[];
  rentChanges: Change[];
  summary: Record<string, number>;
}

interface Preview {
  previousAmount: number | null;
  skipped: { expectedRentId: string; periodStart: string; reason: string }[];
  updates: {
    amount: number;
    expectedRentId: string;
    newAmount: number;
    periodStart: string;
  }[];
}

interface Json<Data> {
  data: Data;
  error: {
    code: string;
    details?: {
      balances?: { currentBalance: number; resultingBalance: number };
      fields: { field: string }[];
    };
  };
}

describe('deposits and rent changes', () => {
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
    idempotencyKey?: string,
    account: TestUser = owner,
  ): Promise<Response> {
    return harness.send(
      method,
      `/accounts/${account.accountId}${suffix}`,
      body,
      { cookie: user.cookie, idempotencyKey },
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

  async function failure(
    response: Response | Promise<Response>,
  ): Promise<Json<unknown>['error']> {
    const json: Json<unknown> = await (await response).json();

    return json.error;
  }

  async function code(response: Response | Promise<Response>): Promise<string> {
    return (await failure(response)).code;
  }

  async function fields(response: Promise<Response>): Promise<string[]> {
    const error = await failure(response);

    return (error.details?.fields ?? []).map((problem) => problem.field);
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
      depositAmount: DEPOSIT,
      endDate: '2026-12-31',
      propertyId: houseId,
      rentAmount: RENT,
      rentFrequency: 'monthly',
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

  function move(
    body: Record<string, unknown>,
    user: TestUser = owner,
    key?: string,
    id = contractId,
  ): Promise<Response> {
    return send('POST', `/contracts/${id}/deposit-movements`, body, user, key);
  }

  // Records a movement and returns it.
  async function movement(body: Record<string, unknown>): Promise<Movement> {
    const before = (await ledger()).deposit.movements.map((entry) => entry.id);

    const response = await move(body);

    expect(response.status).toBe(201);

    const found = (await data<Ledger>(response)).deposit.movements.find(
      (entry) => !before.includes(entry.id),
    );

    if (!found) throw new Error('Expected the new movement');

    return found;
  }

  function propose(
    body: Record<string, unknown> = FROM_JUNE,
    id = contractId,
    user: TestUser = owner,
  ): Promise<Response> {
    return send('POST', `/contracts/${id}/rent-changes`, body, user);
  }

  async function proposed(
    body: Record<string, unknown> = FROM_JUNE,
    id = contractId,
  ): Promise<Change> {
    const response = await propose(body, id);

    expect(response.status).toBe(201);

    const found = (await data<Ledger>(response)).rentChanges.find(
      (change) => change.effectiveDate === body.effectiveDate,
    );

    if (!found) throw new Error('Expected the new rent change');

    return found;
  }

  function preview(id: string): Promise<Preview> {
    return data<Preview>(get(`/rent-changes/${id}/preview`));
  }

  function apply(id: string, expectedRentIds: string[]): Promise<Response> {
    return send('POST', `/rent-changes/${id}/apply`, { expectedRentIds });
  }

  async function applied(id: string): Promise<Ledger> {
    const { updates } = await preview(id);

    const response = await apply(
      id,
      updates.map((update) => update.expectedRentId),
    );

    expect(response.status).toBe(200);

    return data<Ledger>(response);
  }

  async function generate(
    body: Record<string, unknown> = MONTHLY,
    id = contractId,
  ): Promise<Ledger> {
    const response = await send('POST', `/contracts/${id}/rent/schedule`, body);

    expect(response.status).toBe(200);

    return (await data<{ ledger: Ledger }>(response)).ledger;
  }

  function amounts(entries: Entry[]): number[] {
    return entries.map((entry) => entry.amount);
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
    contractId = await contract();
  });

  describe('deposit movements', () => {
    it('start with an empty balance next to the agreed deposit', async () => {
      expect((await ledger()).deposit).toEqual({
        agreedAmount: DEPOSIT,
        balance: 0,
        deductedAmount: 0,
        movements: [],
        receivedAmount: 0,
        returnedAmount: 0,
      });
    });

    it('track money received, returned, and deducted apart from rent', async () => {
      await movement(RECEIVED);
      await movement({ amount: 30_000, date: '2026-12-30', kind: 'returned' });
      await movement({
        amount: 20_000,
        date: '2026-12-31',
        explanation: '  Pintura da sala  ',
        kind: 'deducted',
      });

      const after = await ledger();

      expect(after.deposit).toMatchObject({
        balance: 50_000,
        deductedAmount: 20_000,
        receivedAmount: DEPOSIT,
        returnedAmount: 30_000,
      });
      expect(
        after.deposit.movements.map(
          (entry) => `${entry.date} ${entry.kind} ${String(entry.explanation)}`,
        ),
      ).toEqual([
        '2026-01-02 received null',
        '2026-12-30 returned null',
        '2026-12-31 deducted Pintura da sala',
      ]);
      expect(after.summary).toMatchObject({
        creditAmount: 0,
        receivedAmount: 0,
      });
    });

    it('reject a deduction without an explanation and unknown fields', async () => {
      expect(
        await fields(move({ amount: 1, date: '2026-01-02', kind: 'deducted' })),
      ).toEqual(['explanation']);
      expect(
        (
          await fields(
            move({
              amount: 0,
              confirmedBalance: 1.5,
              date: '2026-02-30',
              extra: true,
              kind: 'kept',
            }),
          )
        ).sort(),
      ).toEqual(['amount', 'confirmedBalance', 'date', 'extra', 'kind']);
      expect((await ledger()).deposit.movements).toEqual([]);
    });

    it('refuse a return below zero until that balance is confirmed, then show it', async () => {
      await movement(RECEIVED);

      const body = { amount: 105_000, date: '2026-12-31', kind: 'returned' };

      const refused = await move(body);

      expect(refused.status).toBe(409);
      expect(await failure(refused)).toMatchObject({
        code: 'DEPOSIT_BALANCE_NEGATIVE',
        details: {
          balances: { currentBalance: DEPOSIT, resultingBalance: -5000 },
        },
      });
      expect((await ledger()).deposit.movements).toHaveLength(1);

      const confirmed = await move({ ...body, confirmedBalance: -5000 });

      expect(confirmed.status).toBe(201);
      expect((await data<Ledger>(confirmed)).deposit.balance).toBe(-5000);
    });

    it('ask again when the balance moved after the warning was shown', async () => {
      await movement(RECEIVED);

      const deduction = {
        amount: 105_000,
        confirmedBalance: -5000,
        date: '2026-12-31',
        explanation: 'Danos',
        kind: 'deducted',
      };

      await movement({ amount: 10_000, date: '2026-12-30', kind: 'returned' });

      const refused = await move(deduction);

      expect(await failure(refused)).toMatchObject({
        code: 'DEPOSIT_BALANCE_NEGATIVE',
        details: {
          balances: { currentBalance: 90_000, resultingBalance: -15_000 },
        },
      });
      expect(
        await status(move({ ...deduction, confirmedBalance: -15_000 })),
      ).toBe(201);
    });

    it('need no confirmation for a change that raises a negative balance', async () => {
      await movement({
        amount: 5000,
        confirmedBalance: -5000,
        date: '2026-01-02',
        kind: 'returned',
      });

      expect(
        await status(
          move({ amount: 1000, date: '2026-01-03', kind: 'received' }),
        ),
      ).toBe(201);
      expect((await ledger()).deposit.balance).toBe(-4000);
    });

    it('correct a movement and keep the correction in the history', async () => {
      const received = await movement(RECEIVED);

      const response = await send(
        'PATCH',
        `/deposit-movements/${received.id}`,
        { amount: 90_000, date: '2026-01-05' },
      );

      expect(response.status).toBe(200);
      expect((await data<Ledger>(response)).deposit).toMatchObject({
        balance: 90_000,
        movements: [{ amount: 90_000, date: '2026-01-05', kind: 'received' }],
      });
      expect(
        await data<unknown[]>(get(`/contracts/${contractId}/rent/history`)),
      ).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            action: 'changed',
            amountAfter: 90_000,
            amountBefore: DEPOSIT,
            dateAfter: '2026-01-05',
            dateBefore: '2026-01-02',
            subjectId: received.id,
            subjectType: 'deposit_movement',
          }),
          expect.objectContaining({
            action: 'added',
            subjectType: 'deposit_movement',
          }),
        ]),
      );
    });

    it('confirm a correction that leaves the balance below zero and keep a deduction explained', async () => {
      const received = await movement(RECEIVED);

      const deducted = await movement({
        amount: 80_000,
        date: '2026-12-31',
        explanation: 'Danos',
        kind: 'deducted',
      });

      const path = `/deposit-movements/${received.id}`;

      expect(await code(send('PATCH', path, { amount: 70_000 }))).toBe(
        'DEPOSIT_BALANCE_NEGATIVE',
      );
      expect(
        await status(
          send('PATCH', path, { amount: 70_000, confirmedBalance: -10_000 }),
        ),
      ).toBe(200);
      expect(
        await fields(
          send('PATCH', `/deposit-movements/${deducted.id}`, {
            explanation: null,
          }),
        ),
      ).toEqual(['explanation']);
      expect((await ledger()).deposit.balance).toBe(-10_000);
    });

    it('delete a movement with confirmation, restore it, and purge it', async () => {
      const received = await movement(RECEIVED);

      await movement({ amount: 40_000, date: '2026-12-31', kind: 'returned' });

      const path = `/deposit-movements/${received.id}`;

      expect(await code(send('DELETE', path, {}))).toBe(
        'DEPOSIT_BALANCE_NEGATIVE',
      );
      expect(
        await status(send('DELETE', `${path}?confirmedBalance=abc`, {})),
      ).toBe(400);
      expect(
        await status(send('DELETE', `${path}?confirmedBalance=-40000`, {})),
      ).toBe(204);
      expect((await ledger()).deposit).toMatchObject({
        balance: -40_000,
        receivedAmount: 0,
      });
      expect(await data<unknown[]>(get('/deleted-items'))).toEqual([
        expect.objectContaining({
          area: 'payments',
          label: '2026-01-02',
          resourceId: received.id,
          resourceType: 'deposit_movement',
        }),
      ]);
      expect(
        await status(
          send(
            'POST',
            `/deleted-items/deposit_movement/${received.id}/restore`,
            {},
          ),
        ),
      ).toBe(204);
      expect((await ledger()).deposit.balance).toBe(60_000);

      await send('DELETE', `${path}?confirmedBalance=-40000`, {});
      await later(RECOVERY);
      await harness.purgeExpired();

      expect(await rows('SELECT kind FROM deposit_movements')).toEqual([
        { kind: 'returned' },
      ]);
      expect(
        await rows(
          `SELECT id FROM rent_history WHERE subject_id = '${received.id}'`,
        ),
      ).toEqual([]);
    });

    it('record a movement once when the same request is sent twice', async () => {
      expect(await status(move(RECEIVED, owner, RENT_REQUEST_KEY))).toBe(201);

      const second = await move(RECEIVED, owner, RENT_REQUEST_KEY);

      expect(second.status).toBe(201);
      expect((await data<Ledger>(second)).deposit.movements).toHaveLength(1);
      expect(
        await code(
          move({ ...RECEIVED, amount: DEPOSIT + 1 }, owner, RENT_REQUEST_KEY),
        ),
      ).toBe('IDEMPOTENCY_KEY_REUSED');
    });

    it('need a signed contract and editing access to payments', async () => {
      const draft = await contract(YEAR_2027, false);

      const received = await movement(RECEIVED);

      expect(await code(move(RECEIVED, owner, undefined, draft))).toBe(
        'CONTRACT_NOT_SIGNED',
      );

      await join({ payments: 'viewer' });

      expect((await ledger(guest)).deposit.balance).toBe(DEPOSIT);
      expect(await status(move(RECEIVED, guest))).toBe(403);
      expect(
        await status(
          send(
            'PATCH',
            `/deposit-movements/${received.id}`,
            { amount: 1 },
            guest,
          ),
        ),
      ).toBe(403);
      expect(
        await status(
          send('DELETE', `/deposit-movements/${received.id}`, {}, guest),
        ),
      ).toBe(403);
      expect(
        await status(
          send(
            'PATCH',
            `/deposit-movements/${received.id}`,
            { amount: 1 },
            outsider,
            undefined,
            outsider,
          ),
        ),
      ).toBe(404);
    });

    it('keep the contract signed and write activity in the payments area', async () => {
      const future = await contract(YEAR_2027);

      await move(RECEIVED, owner, undefined, future);

      expect(
        await code(send('POST', `/contracts/${future}/return-to-draft`, {})),
      ).toBe('CONTRACT_HAS_PAYMENTS');
      expect(await code(send('POST', `/contracts/${future}/cancel`, {}))).toBe(
        'CONTRACT_HAS_PAYMENTS',
      );
      expect(
        await rows(
          "SELECT action, resource_type FROM activity_logs WHERE area = 'payments'",
        ),
      ).toEqual([{ action: 'created', resource_type: 'deposit_movement' }]);
    });
  });

  describe('rent changes', () => {
    it('are recorded as proposals that change nothing', async () => {
      const before = await generate();

      const response = await propose({
        ...FROM_JUNE,
        note: '  Atualização anual  ',
        noticeSentDate: '2026-03-01',
      });

      expect(response.status).toBe(201);

      const after = await data<Ledger>(response);

      expect(after.rentChanges).toEqual([
        {
          appliedAt: null,
          cancelledAt: null,
          createdAt: expect.any(String),
          effectiveDate: '2026-06-01',
          id: expect.any(String),
          newAmount: NEW_RENT,
          note: 'Atualização anual',
          noticeSentDate: '2026-03-01',
          previousAmount: null,
          status: 'proposed',
          updatedAt: expect.any(String),
        },
      ]);
      expect(amounts(after.expectedRents)).toEqual(
        amounts(before.expectedRents),
      );
    });

    it('reject a date before the contract, bad fields, and a second change for the same date', async () => {
      expect(
        await fields(propose({ ...FROM_JUNE, effectiveDate: '2025-12-31' })),
      ).toEqual(['effectiveDate']);
      expect(
        (
          await fields(
            propose({ effectiveDate: '2026-06-31', noticeSentDate: 'soon' }),
          )
        ).sort(),
      ).toEqual(['effectiveDate', 'newAmount', 'noticeSentDate']);

      const first = await proposed();

      expect(await code(propose())).toBe('RENT_CHANGE_DATE_TAKEN');

      const later = await proposed({
        ...FROM_JUNE,
        effectiveDate: '2026-09-01',
      });

      expect(
        await code(
          send('PATCH', `/rent-changes/${later.id}`, {
            effectiveDate: '2026-06-01',
          }),
        ),
      ).toBe('RENT_CHANGE_DATE_TAKEN');
      expect(
        await status(send('POST', `/rent-changes/${first.id}/cancel`, {})),
      ).toBe(200);
      expect(await status(propose())).toBe(201);
    });

    it('can be changed and cancelled while proposed', async () => {
      const change = await proposed();

      const changed = await data<Ledger>(
        send('PATCH', `/rent-changes/${change.id}`, {
          newAmount: 56_000,
          noticeSentDate: '2026-04-01',
        }),
      );

      expect(changed.rentChanges[0]).toMatchObject({
        effectiveDate: '2026-06-01',
        newAmount: 56_000,
        noticeSentDate: '2026-04-01',
        status: 'proposed',
      });

      const cancelled = await data<Ledger>(
        send('POST', `/rent-changes/${change.id}/cancel`, {}),
      );

      expect(cancelled.rentChanges[0]).toMatchObject({
        cancelledAt: expect.any(String),
        status: 'cancelled',
      });
      expect(
        await code(send('POST', `/rent-changes/${change.id}/cancel`, {})),
      ).toBe('RENT_CHANGE_NOT_PROPOSED');
      expect(
        await code(
          send('PATCH', `/rent-changes/${change.id}`, { newAmount: 1 }),
        ),
      ).toBe('RENT_CHANGE_NOT_PROPOSED');
    });

    describe('with a generated year, a paid July, and an agreed August', () => {
      let entries: Entry[];
      let change: Change;

      beforeEach(async () => {
        entries = (await generate()).expectedRents;

        await send('POST', `/contracts/${contractId}/rent-receipts`, {
          allocations: [{ amount: 100, expectedRentId: entries[6].id }],
          amount: 100,
          receivedDate: '2026-02-10',
        });
        await send('PATCH', `/expected-rents/${entries[7].id}`, {
          amount: 30_000,
        });

        change = await proposed();
      });

      it('preview the unpaid entries from the effective date and flag the others', async () => {
        const result = await preview(change.id);

        expect(result.previousAmount).toBe(RENT);
        expect(result.updates.map((update) => update.periodStart)).toEqual([
          '2026-06-01',
          '2026-09-01',
          '2026-10-01',
          '2026-11-01',
          '2026-12-01',
        ]);
        expect(result.updates[0]).toMatchObject({
          amount: RENT,
          expectedRentId: entries[5].id,
          newAmount: NEW_RENT,
        });
        expect(
          result.skipped.map(
            (skipped) => `${skipped.periodStart} ${skipped.reason}`,
          ),
        ).toEqual(['2026-07-01 has_activity', '2026-08-01 different_amount']);
        expect(amounts((await ledger()).expectedRents)).toContain(RENT);
        expect((await ledger()).rentChanges[0].status).toBe('proposed');
      });

      it('apply only to the previewed entries and keep the previous amount', async () => {
        const after = await applied(change.id);

        expect(amounts(after.expectedRents)).toEqual([
          RENT,
          RENT,
          RENT,
          RENT,
          RENT,
          NEW_RENT,
          RENT,
          30_000,
          NEW_RENT,
          NEW_RENT,
          NEW_RENT,
          NEW_RENT,
        ]);
        expect(after.rentChanges[0]).toMatchObject({
          appliedAt: expect.any(String),
          previousAmount: RENT,
          status: 'applied',
        });
        expect(
          await rows(
            `SELECT COUNT(*) AS entries FROM rent_history WHERE action = 'changed' AND related_id = '${change.id}' AND amount_before = ${String(RENT)} AND amount_after = ${String(NEW_RENT)}`,
          ),
        ).toEqual([{ entries: 5 }]);
        expect(
          await rows(
            "SELECT action, resource_id FROM activity_logs WHERE resource_type = 'rent_change' ORDER BY rowid",
          ),
        ).toEqual([
          { action: 'created', resource_id: change.id },
          { action: 'rent_change_applied', resource_id: change.id },
        ]);
      });

      it('change nothing when the entries are no longer the previewed ones', async () => {
        const { updates } = await preview(change.id);

        const ids = updates.map((update) => update.expectedRentId);

        await send('POST', `/expected-rents/${entries[11].id}/reductions`, {
          amount: 100,
          explanation: 'Obras',
        });

        expect(await code(apply(change.id, ids))).toBe(
          'RENT_CHANGE_PREVIEW_OUTDATED',
        );
        expect(await code(apply(change.id, []))).toBe(
          'RENT_CHANGE_PREVIEW_OUTDATED',
        );
        expect(
          await fields(
            send('POST', `/rent-changes/${change.id}/apply`, {
              expectedRentIds: 'all',
            }),
          ),
        ).toEqual(['expectedRentIds']);

        const after = await ledger();

        expect(amounts(after.expectedRents)).not.toContain(NEW_RENT);
        expect(after.rentChanges[0].status).toBe('proposed');
      });

      it('cannot be changed, cancelled, previewed, or applied again once applied', async () => {
        await applied(change.id);

        const path = `/rent-changes/${change.id}`;

        expect(await code(send('PATCH', path, { newAmount: 1 }))).toBe(
          'RENT_CHANGE_NOT_PROPOSED',
        );
        expect(await code(send('POST', `${path}/cancel`, {}))).toBe(
          'RENT_CHANGE_NOT_PROPOSED',
        );
        expect(await code(get(`${path}/preview`))).toBe(
          'RENT_CHANGE_NOT_PROPOSED',
        );
        expect(await code(apply(change.id, []))).toBe(
          'RENT_CHANGE_NOT_PROPOSED',
        );
      });

      it('take the amount of an earlier applied change as the previous amount', async () => {
        await applied(change.id);

        const next = await proposed({
          effectiveDate: '2026-10-01',
          newAmount: 60_000,
        });

        const result = await preview(next.id);

        expect(result.previousAmount).toBe(NEW_RENT);
        expect(result.updates.map((update) => update.periodStart)).toEqual([
          '2026-10-01',
          '2026-11-01',
          '2026-12-01',
        ]);
        expect(result.skipped).toEqual([]);
      });
    });

    it('give generated entries the changed amount from the effective date', async () => {
      const change = await proposed({
        effectiveDate: '2026-07-01',
        newAmount: 60_000,
      });

      expect((await preview(change.id)).updates).toEqual([]);

      await applied(change.id);

      const generated = await generate();

      expect(amounts(generated.expectedRents)).toEqual([
        ...Array<number>(6).fill(RENT),
        ...Array<number>(6).fill(60_000),
      ]);
    });

    it('give the entries of an automatic renewal the changed amount', async () => {
      const renewing = await contract({
        ...YEAR_2027,
        renewalMonths: MONTHS_PER_YEAR,
      });

      await generate({ ...MONTHLY, automatic: true }, renewing);

      const change = await proposed(
        { effectiveDate: '2028-01-01', newAmount: NEW_RENT },
        renewing,
      );

      await applied(change.id);

      expect(
        await status(send('POST', `/contracts/${renewing}/renewals`, {})),
      ).toBe(201);
      expect(amounts((await ledger(owner, renewing)).expectedRents)).toEqual([
        ...Array<number>(MONTHS_PER_YEAR).fill(RENT),
        ...Array<number>(MONTHS_PER_YEAR).fill(NEW_RENT),
      ]);
    });

    it('need editing access to payments and stay inside the account', async () => {
      const change = await proposed();

      await join({ payments: 'viewer' });

      expect((await ledger(guest)).rentChanges).toHaveLength(1);
      expect(
        await status(
          propose(
            { ...FROM_JUNE, effectiveDate: '2026-07-01' },
            contractId,
            guest,
          ),
        ),
      ).toBe(403);
      expect(
        await status(get(`/rent-changes/${change.id}/preview`, guest)),
      ).toBe(403);
      expect(
        await status(
          send(
            'POST',
            `/rent-changes/${change.id}/apply`,
            { expectedRentIds: [] },
            guest,
          ),
        ),
      ).toBe(403);
      expect(
        await status(
          send(
            'POST',
            `/rent-changes/${change.id}/cancel`,
            {},
            outsider,
            undefined,
            outsider,
          ),
        ),
      ).toBe(404);
    });

    it('are forgotten when the contract returns to draft', async () => {
      const future = await contract(YEAR_2027);

      await proposed(
        { effectiveDate: '2027-06-01', newAmount: NEW_RENT },
        future,
      );

      expect(
        await status(send('POST', `/contracts/${future}/return-to-draft`, {})),
      ).toBe(200);
      expect(await rows('SELECT id FROM rent_changes')).toEqual([]);
    });
  });
});
