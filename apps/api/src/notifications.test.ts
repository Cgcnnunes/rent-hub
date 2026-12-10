import { describe, expect, it } from 'vitest';
import { AREAS, MillisecondsPerEnum } from '@rent-hub/contracts';

import { RENT, RENT_PERIODS, useRentTest } from './testing/index.ts';
import type { TestUser } from './testing/index.ts';

// The harness clock starts on 2026-03-01 at 10:00 UTC, which is the same day in Lisbon.
const { FEBRUARY, JANUARY, MARCH } = RENT_PERIODS;

const APRIL = {
  amount: RENT,
  dueDate: '2026-04-10',
  periodEnd: '2026-04-30',
  periodStart: '2026-04-01',
};

// Reminders 60, 30, and 7 days before fall on 2026-02-14, 2026-03-16, and 2026-04-08.
const DEADLINE = '2026-04-15';

// Viewer access to the areas given and no access to any other; an invitation grants viewer to unnamed areas.
function only(...areas: string[]): Record<string, string> {
  return Object.fromEntries(
    AREAS.map((area) => [area, areas.includes(area) ? 'viewer' : 'no_access']),
  );
}

interface Alert {
  date: string;
  daysBefore: number | null;
  id: string;
  kind: string;
  property: { id: string; name: string | null };
  readAt: string | null;
  remainingAmount: number | null;
}

interface AlertList {
  data: Alert[];
  unreadCount: number;
}

interface Event {
  date: string;
  kind: string;
  title: string | null;
}

describe('notifications and calendar', () => {
  const rentTest = useRentTest({
    noticeDeadline: DEADLINE,
    renewalMonths: 12,
    rentAmount: RENT,
    rentFrequency: 'monthly',
  });

  const {
    code,
    created,
    data,
    expectedRent,
    get,
    join,
    later,
    rows,
    send,
    status,
  } = rentTest.api;

  async function alerts(user?: TestUser): Promise<AlertList> {
    const response = await get('/notifications', user);

    expect(response.status).toBe(200);

    return response.json();
  }

  async function kinds(user?: TestUser): Promise<string[]> {
    return (await alerts(user)).data.map(
      (alert) => `${alert.kind} ${alert.date}`,
    );
  }

  function expected(body: typeof MARCH): Promise<string> {
    return expectedRent(rentTest.setup().contractId, body);
  }

  function pay(expectedRentId: string, amount: number): Promise<Response> {
    const { contractId } = rentTest.setup();

    return send('POST', `/contracts/${contractId}/rent-receipts`, {
      allocations: [{ amount, expectedRentId }],
      amount,
      receivedDate: '2026-02-20',
    });
  }

  function changeContract(body: unknown): Promise<Response> {
    return send('PATCH', `/contracts/${rentTest.setup().contractId}`, body);
  }

  function markRead(id: string, read: unknown, user?: TestUser) {
    return send('PATCH', `/notifications/${id}`, { read }, user);
  }

  // Moves the clock to the moment given and signs the owner in again.
  async function advanceTo(moment: string): Promise<void> {
    const { harness } = rentTest.setup();

    await later(
      (Date.parse(moment) - harness.now().getTime()) /
        MillisecondsPerEnum.SECOND,
    );
  }

  function calendar(query: string, user?: TestUser): Promise<Response> {
    return get(`/calendar${query}`, user);
  }

  async function events(query: string, user?: TestUser): Promise<string[]> {
    const response = await calendar(query, user);

    expect(response.status).toBe(200);

    return ((await response.json()).data as Event[]).map((event) =>
      [event.date, event.kind, event.title].filter(Boolean).join(' '),
    );
  }

  describe('overdue rent', () => {
    it('alerts from the day after the due date while a balance remains', async () => {
      await changeContract({ noticeReminderDays: [] });

      const januaryId = await expected(JANUARY);

      await expected(FEBRUARY);
      await expected(MARCH);

      const list = await alerts();

      // March is due today, so it is not yet overdue.
      expect(list.unreadCount).toBe(2);
      expect(list.data.map((alert) => alert.date)).toEqual([
        '2026-02-09',
        '2026-01-09',
      ]);
      expect(list.data[1]).toEqual({
        area: 'payments',
        contractId: rentTest.setup().contractId,
        currency: 'EUR',
        date: '2026-01-09',
        daysBefore: null,
        dueDate: '2026-01-08',
        expectedRentId: januaryId,
        id: `r-${januaryId}-20260108`,
        kind: 'overdue_rent',
        noticeDeadline: null,
        property: { id: rentTest.setup().houseId, name: 'Casa Alfama' },
        readAt: null,
        remainingAmount: RENT,
        room: null,
      });
    });

    it('counts confirmed allocations and agreed reductions, not unallocated credit', async () => {
      await changeContract({ noticeReminderDays: [] });

      const januaryId = await expected(JANUARY);

      const februaryId = await expected(FEBRUARY);

      expect((await pay(januaryId, 20_000)).status).toBe(201);

      const { contractId } = rentTest.setup();

      // Credit that is not allocated lowers no balance.
      await send('POST', `/contracts/${contractId}/rent-receipts`, {
        allocations: [],
        amount: RENT,
        receivedDate: '2026-02-20',
      });

      let list = await alerts();

      expect(list.data.map((alert) => alert.remainingAmount)).toEqual([
        RENT,
        30_000,
      ]);

      expect((await pay(januaryId, 30_000)).status).toBe(201);
      expect(
        (
          await send('POST', `/expected-rents/${februaryId}/reductions`, {
            amount: RENT,
            explanation: 'Agreed for repairs',
          })
        ).status,
      ).toBe(201);

      list = await alerts();

      expect(list).toEqual({
        data: [],
        page: { nextCursor: null },
        unreadCount: 0,
      });
    });

    it('turns overdue at midnight in Lisbon, not in UTC', async () => {
      await changeContract({ noticeReminderDays: [] });
      await expected(APRIL);

      // Lisbon is one hour ahead of UTC in summer time.
      await advanceTo('2026-04-10T22:59:00.000Z');

      expect(await kinds()).toEqual([]);

      await advanceTo('2026-04-10T23:00:00.000Z');

      expect(await kinds()).toEqual(['overdue_rent 2026-04-11']);
    });
  });

  describe('renewal reminders', () => {
    it('warns at once about passed reminders and shows each later one in turn', async () => {
      const contract = await data<{
        noticeReminders: unknown[];
      }>(get(`/contracts/${rentTest.setup().contractId}`));

      expect(contract.noticeReminders).toEqual([
        { date: '2026-02-14', daysBefore: 60, passed: true },
        { date: '2026-03-16', daysBefore: 30, passed: false },
        { date: '2026-04-08', daysBefore: 7, passed: false },
      ]);

      const [first] = (await alerts()).data;

      expect(first).toMatchObject({
        area: 'contracts',
        date: '2026-02-14',
        daysBefore: 60,
        kind: 'renewal_reminder',
        noticeDeadline: DEADLINE,
      });
      expect((await markRead(first.id, true)).status).toBe(200);

      await advanceTo('2026-03-16T09:00:00.000Z');

      const [second] = (await alerts()).data;

      // A later reminder replaces the earlier one and is unread again.
      expect(second).toMatchObject({ daysBefore: 30, readAt: null });
      expect(second.id).not.toBe(first.id);

      await advanceTo('2026-04-15T22:00:00.000Z');

      expect(await kinds()).toEqual(['renewal_reminder 2026-04-08']);

      await advanceTo('2026-04-15T23:00:00.000Z');

      expect(await kinds()).toEqual([]);
    });

    it('follows the reminder days chosen for the contract and stops once resolved', async () => {
      const { contractId } = rentTest.setup();

      expect(
        (await changeContract({ noticeReminderDays: [45, 50] })).status,
      ).toBe(200);
      expect(
        await data<{ noticeReminderDays: number[] }>(
          get(`/contracts/${contractId}`),
        ),
      ).toMatchObject({ noticeReminderDays: [50, 45] });
      expect(await kinds()).toEqual(['renewal_reminder 2026-03-01']);

      for (const invalid of [
        [0],
        [366],
        [7, 7],
        [1, 2, 3, 4, 5, 6],
        '7',
        null,
      ]) {
        expect(
          await code(changeContract({ noticeReminderDays: invalid })),
        ).toBe('VALIDATION_FAILED');
      }

      expect((await changeContract({ noticeReminderDays: [] })).status).toBe(
        200,
      );
      expect(await kinds()).toEqual([]);

      await changeContract({ noticeReminderDays: [60] });

      expect(
        (
          await send('PUT', `/contracts/${contractId}/non-renewal`, {
            intendedEndDate: '2026-12-31',
            noticeSentDate: '2026-03-01',
          })
        ).status,
      ).toBe(200);
      expect(await kinds()).toEqual([]);
    });
  });

  describe('read state', () => {
    it('marks an alert read and unread for the current member only', async () => {
      await expected(FEBRUARY);
      await join(only('contracts', 'notifications', 'payments'));

      const { guest, harness } = rentTest.setup();

      const [, overdue] = (await alerts()).data;

      const marked = await markRead(overdue.id, true);

      expect(marked.status).toBe(200);
      expect((await marked.json()).data).toMatchObject({
        id: overdue.id,
        readAt: harness.now().toISOString(),
      });
      expect((await alerts()).unreadCount).toBe(1);
      expect((await alerts(guest)).unreadCount).toBe(2);

      expect((await markRead(overdue.id, true)).status).toBe(200);
      expect((await markRead(overdue.id, false)).status).toBe(200);
      expect((await alerts()).unreadCount).toBe(2);
    });

    it('rejects a bad request and an alert that does not apply', async () => {
      await expected(FEBRUARY);

      const [, overdue] = (await alerts()).data;

      expect(await code(markRead(overdue.id, 'yes'))).toBe('VALIDATION_FAILED');
      expect(
        await code(
          send('PATCH', `/notifications/${overdue.id}`, {
            read: true,
            seen: 1,
          }),
        ),
      ).toBe('VALIDATION_FAILED');
      expect(
        await code(send('PATCH', `/notifications/${overdue.id}`, {})),
      ).toBe('VALIDATION_FAILED');
      expect(await status(markRead('r-missing-20260208', true))).toBe(404);
      expect(await status(markRead('not.valid', true))).toBe(400);
    });

    it('forgets what a member read when the member leaves', async () => {
      await expected(FEBRUARY);
      await join(only('contracts', 'notifications', 'payments'));

      const { guest } = rentTest.setup();

      const [first] = (await alerts(guest)).data;

      expect((await markRead(first.id, true, guest)).status).toBe(200);
      expect(await rows('SELECT user_id FROM notification_reads')).toEqual([
        { user_id: guest.userId },
      ]);
      expect(await status(send('DELETE', `/members/${guest.userId}`))).toBe(
        204,
      );
      expect(await rows('SELECT user_id FROM notification_reads')).toEqual([]);
    });
  });

  describe('preferences and access', () => {
    it('leaves out the kinds a person turned off', async () => {
      await expected(FEBRUARY);

      const { harness, owner } = rentTest.setup();

      await harness.send(
        'PATCH',
        '/me/preferences',
        { notifyOverdueRent: false },
        { cookie: owner.cookie },
      );

      expect(await kinds()).toEqual(['renewal_reminder 2026-02-14']);

      await harness.send(
        'PATCH',
        '/me/preferences',
        { notifyOverdueRent: true, notifyRenewalReminders: false },
        { cookie: owner.cookie },
      );

      expect(await kinds()).toEqual(['overdue_rent 2026-02-09']);
    });

    it('shows only alerts of areas the member can read, and hides them as soon as access ends', async () => {
      await expected(FEBRUARY);
      await join(only('notifications', 'payments'));

      const { guest } = rentTest.setup();

      const [overdue] = (await alerts(guest)).data;

      // Without access to properties, the property is not named.
      expect(overdue).toMatchObject({
        kind: 'overdue_rent',
        property: { name: null },
      });
      expect((await alerts(guest)).data).toHaveLength(1);
      expect((await markRead(overdue.id, true, guest)).status).toBe(200);

      const revoke = (payments: string): Promise<Response> =>
        send('PATCH', `/members/${guest.userId}`, { access: { payments } });

      expect((await revoke('no_access')).status).toBe(200);
      expect((await alerts(guest)).data).toEqual([]);
      expect(await status(markRead(overdue.id, false, guest))).toBe(404);

      // Restored access shows the alert again, as it still applies, and as read.
      expect((await revoke('viewer')).status).toBe(200);
      expect((await alerts(guest)).data).toEqual([
        { ...overdue, readAt: expect.any(String) },
      ]);
    });

    it('needs access to notifications and keeps accounts apart', async () => {
      await expected(FEBRUARY);
      await join(only('payments'));

      const { guest, harness, outsider, owner } = rentTest.setup();

      expect(await code(get('/notifications', guest))).toBe('FORBIDDEN');

      const theirs = await harness.get(
        `/accounts/${owner.accountId}/notifications`,
        outsider.cookie,
      );

      expect(theirs.status).toBe(404);

      const own = await harness.get(
        `/accounts/${outsider.accountId}/notifications`,
        outsider.cookie,
      );

      expect((await own.json()).data).toEqual([]);
    });
  });

  describe('calendar', () => {
    const RANGE = '?from=2026-01-01&to=2026-12-31';

    it('lists the dated events of the range in order', async () => {
      const { houseId } = rentTest.setup();

      await expected(FEBRUARY);
      await expected(MARCH);
      await created(`/properties/${houseId}/maintenance`, {
        plannedDate: '2026-03-20',
        reportedDate: '2026-03-01',
        title: 'Fix the boiler',
      });
      await created(`/properties/${houseId}/maintenance`, {
        reportedDate: '2026-03-01',
        title: 'Not planned yet',
      });

      expect(await events(RANGE)).toEqual([
        '2026-01-01 contract_start',
        '2026-02-08 rent_due',
        '2026-02-14 notice_reminder',
        '2026-03-01 rent_due',
        '2026-03-16 notice_reminder',
        '2026-03-20 maintenance_planned Fix the boiler',
        '2026-04-08 notice_reminder',
        '2026-04-15 notice_deadline',
        '2026-12-31 contract_end',
      ]);
      expect(await events('?from=2026-03-01&to=2026-03-16')).toEqual([
        '2026-03-01 rent_due',
        '2026-03-16 notice_reminder',
      ]);

      const response = await calendar('?from=2026-02-08&to=2026-02-08');

      expect(await response.json()).toEqual({
        data: [
          {
            amount: RENT,
            area: 'payments',
            contractId: rentTest.setup().contractId,
            currency: 'EUR',
            date: '2026-02-08',
            daysBefore: null,
            expectedRentId: expect.any(String),
            id: expect.any(String),
            kind: 'rent_due',
            maintenanceId: null,
            property: { id: houseId, name: 'Casa Alfama' },
            rentStatus: 'overdue',
            room: null,
            title: null,
          },
        ],
        from: '2026-02-08',
        to: '2026-02-08',
      });
    });

    it('rejects ranges that are missing, invalid, reversed, or too long', async () => {
      for (const query of [
        '',
        '?from=2026-01-01',
        '?from=2026-02-30&to=2026-03-01',
        '?from=2026-03-02&to=2026-03-01',
        '?from=2026-01-01&to=2027-01-02',
        '?from=2026-01-01&to=2026-01-02&to=2026-01-03',
        '?from=2026-01-01&to=2026-01-02&kind=rent_due',
      ]) {
        expect(await code(calendar(query))).toBe('MALFORMED_REQUEST');
      }

      expect(await status(calendar('?from=2026-01-01&to=2027-01-01'))).toBe(
        200,
      );
    });

    it('shows only the event kinds of areas the member can read', async () => {
      const { houseId } = rentTest.setup();

      await expected(FEBRUARY);
      await created(`/properties/${houseId}/maintenance`, {
        plannedDate: '2026-03-20',
        reportedDate: '2026-03-01',
        title: 'Fix the boiler',
      });
      await join(only('maintenance'));

      const { guest } = rentTest.setup();

      expect(await events(RANGE, guest)).toEqual([
        '2026-03-20 maintenance_planned Fix the boiler',
      ]);

      const [event] = (await (await calendar(RANGE, guest)).json()).data;

      expect(event.property).toEqual({ id: houseId, name: null });

      await send('PATCH', `/members/${guest.userId}`, {
        access: { maintenance: 'no_access', payments: 'viewer' },
      });

      expect(await events(RANGE, guest)).toEqual(['2026-02-08 rent_due']);

      await send('PATCH', `/members/${guest.userId}`, {
        access: { payments: 'no_access' },
      });

      expect(await code(calendar(RANGE, guest))).toBe('FORBIDDEN');
    });
  });
});
