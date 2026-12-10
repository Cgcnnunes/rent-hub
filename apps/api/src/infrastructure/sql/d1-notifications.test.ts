import { describe, expect, it } from 'vitest';

import {
  LOCAL_D1_TIMEOUT,
  RENT,
  TEST_HOUSE,
  TEST_TENANT,
  createContractApi,
  createHarness,
  createUser,
  useLocalD1,
} from '../../testing/index.ts';

interface Alert {
  id: string;
  kind: string;
  readAt: string | null;
}

describe('notifications in local D1', () => {
  const database = useLocalD1();

  it(
    'derives alerts, keeps the first read, stores choices, and forgets reads of a member who leaves',
    async () => {
      const harness = createHarness(database());

      const owner = await createUser(
        harness,
        'd1-alerts@example.com',
        '203.0.113.50',
      );

      const guest = await createUser(
        harness,
        'd1-guest@example.com',
        '203.0.113.51',
      );

      const ids = { house: '', tenant: '' };

      const api = createContractApi({
        database,
        guest: () => guest,
        harness: () => harness,
        owner: () => owner,
        propertyId: () => ids.house,
        tenantId: () => ids.tenant,
      });

      ids.house = await api.created('/properties', TEST_HOUSE);
      ids.tenant = await api.created('/tenants', TEST_TENANT);

      const contractId = await api.contract({
        noticeDeadline: '2026-04-15',
        noticeReminderDays: [7, 60],
        renewalMonths: 12,
      });

      await api.send('POST', `/contracts/${contractId}/expected-rents`, {
        amount: RENT,
        dueDate: '2026-02-08',
        periodEnd: '2026-02-28',
        periodStart: '2026-02-01',
      });

      expect(
        await api.data<{ noticeReminderDays: number[] }>(
          api.get(`/contracts/${contractId}`),
        ),
      ).toMatchObject({ noticeReminderDays: [60, 7] });

      const list = await api.data<Alert[]>(api.get('/notifications'));

      expect(list.map((alert) => alert.kind)).toEqual([
        'renewal_reminder',
        'overdue_rent',
      ]);

      const [reminder] = list;

      const read = async (): Promise<Alert> =>
        api.data<Alert>(
          api.send('PATCH', `/notifications/${reminder.id}`, { read: true }),
        );

      const first = await read();

      await api.later(60);

      // Reading it again keeps the first moment.
      expect((await read()).readAt).toBe(first.readAt);

      const preferences = await harness.send(
        'PATCH',
        '/me/preferences',
        { notifyRenewalReminders: false },
        { cookie: owner.cookie },
      );

      expect((await preferences.json()).data).toMatchObject({
        notifyOverdueRent: true,
        notifyRenewalReminders: false,
      });

      await api.join({ notifications: 'viewer' });

      const [theirs] = await api.data<Alert[]>(
        api.get('/notifications', guest),
      );

      await api.send(
        'PATCH',
        `/notifications/${theirs.id}`,
        { read: true },
        guest,
      );

      const readers = 'SELECT user_id FROM notification_reads ORDER BY user_id';

      expect(await api.rows(readers)).toHaveLength(2);
      expect(await api.remove(`/members/${guest.userId}`)).toBe(204);
      expect(await api.rows(readers)).toEqual([{ user_id: owner.userId }]);
    },
    LOCAL_D1_TIMEOUT,
  );
});
