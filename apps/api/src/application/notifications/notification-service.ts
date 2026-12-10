import { AreaEnum } from '@rent-hub/contracts';
import type {
  AreaAccess,
  CalendarEvent,
  Notification,
} from '@rent-hub/contracts';

import { allows, businessDate } from '../../domain/index.ts';
import type { AuthenticatedUser } from '../auth/index.ts';
import { currentAlerts } from './alerts.ts';
import type { Alert } from './alerts.ts';
import { calendarEvents, readsCalendar } from './calendar-events.ts';
import type { CalendarRange } from './calendar-events.ts';
import { NotificationError } from './ports.ts';
import type { NotificationDependencies } from './ports.ts';

export interface NotificationList {
  notifications: Notification[];
  unreadCount: number;
}

export interface NotificationService {
  calendar(
    user: AuthenticatedUser,
    accountId: string,
    range: CalendarRange,
  ): Promise<CalendarEvent[]>;

  // The current member's alerts, newest first. Each read recomputes them and checks access again.
  list(user: AuthenticatedUser, accountId: string): Promise<NotificationList>;

  // Fails as not found when the alert no longer applies or its record can no longer be read.
  update(
    user: AuthenticatedUser,
    accountId: string,
    notificationId: string,
    read: boolean,
  ): Promise<Notification>;
}

function withReadState(alert: Alert, reads: Map<string, string>): Notification {
  return { ...alert, readAt: reads.get(alert.id) ?? null };
}

export function createNotificationService(
  dependencies: NotificationDependencies,
): NotificationService {
  const { accounts, clock, contracts, maintenance, properties, rent } =
    dependencies;

  const { preferences, repository } = dependencies;

  async function access(
    user: AuthenticatedUser,
    accountId: string,
  ): Promise<AreaAccess> {
    const granted = (await accounts.getAccess(user, accountId)).access;

    if (!allows(granted[AreaEnum.NOTIFICATIONS], 'read')) {
      throw new NotificationError('forbidden');
    }

    return granted;
  }

  async function alerts(
    user: AuthenticatedUser,
    accountId: string,
  ): Promise<Alert[]> {
    const granted = await access(user, accountId);

    const [records, ledgers, chosen] = await Promise.all([
      contracts.list(accountId, null),
      rent.ledgers(accountId),
      preferences.get(user),
    ]);

    return currentAlerts({
      access: granted,
      ledgers,
      preferences: chosen,
      records,
      today: businessDate(clock.now()),
    });
  }

  return {
    async calendar(user, accountId, range) {
      const { access: granted } = await accounts.getAccess(user, accountId);

      if (!readsCalendar(granted)) throw new NotificationError('forbidden');

      const [records, ledgers, planned, active, archived] = await Promise.all([
        contracts.list(accountId, null),
        rent.ledgers(accountId),
        maintenance.list(accountId, { propertyId: null, status: null }),
        properties.listProperties(accountId, false),
        properties.listProperties(accountId, true),
      ]);

      return calendarEvents({
        access: granted,
        ledgers,
        maintenance: planned,
        properties: [...active, ...archived],
        range,
        records,
        today: businessDate(clock.now()),
      });
    },

    async list(user, accountId) {
      // Access is checked before anything else is read.
      const current = await alerts(user, accountId);

      const reads = await repository.listReads(accountId, user.userId);

      const notifications = current.map((alert) => withReadState(alert, reads));

      return {
        notifications,
        unreadCount: notifications.filter((entry) => entry.readAt === null)
          .length,
      };
    },

    async update(user, accountId, notificationId, read) {
      const alert = (await alerts(user, accountId)).find(
        (candidate) => candidate.id === notificationId,
      );

      if (!alert) throw new NotificationError('not_found');

      if (read) {
        await repository.markRead(
          accountId,
          user.userId,
          notificationId,
          clock.now().toISOString(),
        );
      } else {
        await repository.markUnread(accountId, user.userId, notificationId);
      }

      return withReadState(
        alert,
        await repository.listReads(accountId, user.userId),
      );
    },
  };
}
