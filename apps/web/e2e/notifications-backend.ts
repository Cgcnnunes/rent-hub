import type { Page } from '@playwright/test';

import { SIGNED_CONTRACT_ID } from './contracts-backend';
import { NOW } from './fixtures';
import {
  data,
  listPage,
  notFound,
  queuedFailure,
  readRequest,
  recordOf,
} from './mock-route';
import type { Failure, RecordedRequest } from './mock-route';
import { PROPERTY_ID, PROPERTY_NAME } from './portfolio-backend';

const NOTIFICATIONS_ROUTE =
  /\/api\/v1\/accounts\/[^/]+\/(?:notifications|calendar)/;
const NOTIFICATION_PATH = /^\/accounts\/[^/]+\/notifications\/([^/]+)$/;
const CALENDAR_PATH = /^\/accounts\/[^/]+\/calendar$/;

export const OVERDUE_ID = 'r-rent-1-20261202';
export const SOON_ID = 'n-contract-1-20261207-7';
export const LATER_ID = 'n-contract-4-20261206-30';
export const SEEN_ID = 'n-contract-4-20261107-60';

const PROPERTY = { id: PROPERTY_ID, name: PROPERTY_NAME };
const HIDDEN_PROPERTY = { id: 'property-3', name: null };
const ROOM = { id: 'room-2', name: 'Quarto verde' };

interface StoredNotification {
  area: string;
  contractId: string;
  currency: string;
  date: string;
  daysBefore: number | null;
  dueDate: string | null;
  expectedRentId: string | null;
  id: string;
  kind: string;
  noticeDeadline: string | null;
  property: { id: string; name: string | null };
  readAt: string | null;
  remainingAmount: number | null;
  room: { id: string; name: string | null } | null;
}

export interface Alerts {
  events: Record<string, unknown>[];
  // Answers the next change with this error instead of applying it.
  failNext: Failure | null;
  notifications: StoredNotification[];
  requests: RecordedRequest[];
}

function reminder(
  id: string,
  contractId: string,
  date: string,
  daysBefore: number,
  noticeDeadline: string,
  rest: Partial<StoredNotification> = {},
): StoredNotification {
  return {
    area: 'contracts',
    contractId,
    currency: 'EUR',
    date,
    daysBefore,
    dueDate: null,
    expectedRentId: null,
    id,
    kind: 'renewal_reminder',
    noticeDeadline,
    property: PROPERTY,
    readAt: null,
    remainingAmount: null,
    room: null,
    ...rest,
  };
}

function event(
  id: string,
  kind: string,
  date: string,
  rest: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    amount: null,
    area: 'contracts',
    contractId: SIGNED_CONTRACT_ID,
    currency: 'EUR',
    date,
    daysBefore: null,
    expectedRentId: null,
    id,
    kind,
    maintenanceId: null,
    property: PROPERTY,
    rentStatus: null,
    room: null,
    title: null,
    ...rest,
  };
}

export function createAlerts(): Alerts {
  return {
    events: [
      event('rent-due-1', 'rent_due', '2026-12-01', {
        amount: 65_000,
        area: 'payments',
        expectedRentId: 'rent-1',
        rentStatus: 'overdue',
      }),
      event('reminder-1', 'notice_reminder', '2026-12-07', { daysBefore: 7 }),
      event('deadline-1', 'notice_deadline', '2026-12-14'),
      event('maintenance-1', 'maintenance_planned', '2026-12-14', {
        area: 'maintenance',
        contractId: null,
        maintenanceId: 'maintenance-2',
        title: 'Pintar a sala',
      }),
      event('rent-due-2', 'rent_due', '2027-01-01', {
        amount: 0,
        area: 'payments',
        expectedRentId: 'rent-2',
        rentStatus: 'settled',
      }),
      event('end-1', 'contract_end', '2027-01-31', { room: ROOM }),
    ],
    failNext: null,
    notifications: [
      reminder(SOON_ID, SIGNED_CONTRACT_ID, '2026-12-07', 7, '2026-12-14', {
        room: ROOM,
      }),
      {
        ...reminder(OVERDUE_ID, SIGNED_CONTRACT_ID, '2026-12-02', 0, ''),
        area: 'payments',
        daysBefore: null,
        dueDate: '2026-12-01',
        expectedRentId: 'rent-1',
        kind: 'overdue_rent',
        noticeDeadline: null,
        remainingAmount: 65_000,
      },
      reminder(LATER_ID, 'contract-4', '2026-12-06', 30, '2027-01-05', {
        property: HIDDEN_PROPERTY,
      }),
      reminder(SEEN_ID, 'contract-4', '2026-11-07', 60, '2027-01-05', {
        property: HIDDEN_PROPERTY,
        readAt: NOW,
      }),
    ],
    requests: [],
  };
}

function unread(alerts: Alerts): number {
  return alerts.notifications.filter((entry) => entry.readAt === null).length;
}

// Answers the alert and calendar endpoints.
export async function mockAlerts(page: Page, alerts: Alerts): Promise<void> {
  await page.route(NOTIFICATIONS_ROUTE, (route) => {
    const request = readRequest(route);

    alerts.requests.push(recordOf(request));

    const failed = queuedFailure(alerts, request);

    if (failed) return failed;

    if (CALENDAR_PATH.test(request.path)) {
      const from = request.url.searchParams.get('from') ?? '';
      const to = request.url.searchParams.get('to') ?? '';

      return data(
        route,
        alerts.events.filter(
          (entry) => String(entry.date) >= from && String(entry.date) <= to,
        ),
      );
    }

    const [, notificationId] = NOTIFICATION_PATH.exec(request.path) ?? [];

    if (notificationId === undefined) {
      return listPage(route, alerts.notifications, {
        unreadCount: unread(alerts),
      });
    }

    const found = alerts.notifications.find(
      (entry) => entry.id === notificationId,
    );

    if (!found) return notFound(route);

    found.readAt = request.body.read === true ? NOW : null;

    return data(route, found);
  });
}
