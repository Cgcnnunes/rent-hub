import {
  AREAS,
  CALENDAR_EVENT_KINDS,
  CURRENCY,
  HttpMethodEnum,
  NOTIFICATION_KINDS,
  QueryParameterEnum,
  RENT_STATUSES,
  RequestFieldEnum,
} from '@rent-hub/contracts';
import type { CalendarEvent, Notification } from '@rent-hub/contracts';

import {
  apiRequest,
  dataOf,
  isObject,
  isOptionalNumber,
  isOptionalText,
} from './api';
import type { ApiResult } from './api';
import { allOf, oneOf, partyOf } from './contracts-api';

// The alerts of the current member, with how many are still unread.
export interface NotificationList {
  notifications: Notification[];
  unreadCount: number;
}

// The events of a range of days, both ends included.
export interface CalendarRange {
  from: string;
  to: string;
}

// A room, or null when the record is about the whole property.
export function roomOf(value: unknown) {
  return value === null ? null : partyOf(value);
}

export function notificationOf(value: unknown): Notification | null {
  if (!isObject(value)) return null;

  const area = oneOf(AREAS, value.area);

  const kind = oneOf(NOTIFICATION_KINDS, value.kind);

  const property = partyOf(value.property);

  const room = roomOf(value.room);

  const { contractId, currency, date, daysBefore, dueDate } = value;

  const { expectedRentId, id, noticeDeadline, readAt, remainingAmount } = value;

  if (
    !area ||
    !kind ||
    !property ||
    (room === null && value.room !== null) ||
    typeof contractId !== 'string' ||
    currency !== CURRENCY ||
    typeof date !== 'string' ||
    !isOptionalNumber(daysBefore) ||
    !isOptionalText(dueDate) ||
    !isOptionalText(expectedRentId) ||
    typeof id !== 'string' ||
    !isOptionalText(noticeDeadline) ||
    !isOptionalText(readAt) ||
    !isOptionalNumber(remainingAmount)
  ) {
    return null;
  }

  return {
    area,
    contractId,
    currency: CURRENCY,
    date,
    daysBefore,
    dueDate,
    expectedRentId,
    id,
    kind,
    noticeDeadline,
    property,
    readAt,
    remainingAmount,
    room,
  };
}

function rentStatusOf(value: unknown) {
  return value === null ? null : oneOf(RENT_STATUSES, value);
}

export function calendarEventOf(value: unknown): CalendarEvent | null {
  if (!isObject(value)) return null;

  const area = oneOf(AREAS, value.area);

  const kind = oneOf(CALENDAR_EVENT_KINDS, value.kind);

  const property = partyOf(value.property);

  const room = roomOf(value.room);

  const rentStatus = rentStatusOf(value.rentStatus);

  const { amount, contractId, currency, date, daysBefore } = value;

  const { expectedRentId, id, maintenanceId, title } = value;

  if (
    !area ||
    !kind ||
    !property ||
    (room === null && value.room !== null) ||
    rentStatus === undefined ||
    !isOptionalNumber(amount) ||
    !isOptionalText(contractId) ||
    currency !== CURRENCY ||
    typeof date !== 'string' ||
    !isOptionalNumber(daysBefore) ||
    !isOptionalText(expectedRentId) ||
    typeof id !== 'string' ||
    !isOptionalText(maintenanceId) ||
    !isOptionalText(title)
  ) {
    return null;
  }

  return {
    amount,
    area,
    contractId,
    currency: CURRENCY,
    date,
    daysBefore,
    expectedRentId,
    id,
    kind,
    maintenanceId,
    property,
    rentStatus,
    room,
    title,
  };
}

function parseNotificationList(value: unknown): NotificationList | null {
  if (!isObject(value)) return null;

  const notifications = allOf(value.data, notificationOf);

  const { unreadCount } = value;

  return notifications && typeof unreadCount === 'number'
    ? { notifications, unreadCount }
    : null;
}

function parseNotification(value: unknown): Notification | null {
  return notificationOf(dataOf(value));
}

function parseCalendar(value: unknown): CalendarEvent[] | null {
  return allOf(dataOf(value), calendarEventOf);
}

function notificationsPath(accountId: string): string {
  return `/accounts/${accountId}/notifications`;
}

// Lists the alerts that apply now, overdue rent first.
export function listNotifications(
  accountId: string,
): Promise<ApiResult<NotificationList>> {
  return apiRequest(
    HttpMethodEnum.GET,
    notificationsPath(accountId),
    parseNotificationList,
  );
}

// Marks an alert as read, or as unread again.
export function setNotificationRead(
  accountId: string,
  notificationId: string,
  read: boolean,
): Promise<ApiResult<Notification>> {
  return apiRequest(
    HttpMethodEnum.PATCH,
    `${notificationsPath(accountId)}/${notificationId}`,
    parseNotification,
    { [RequestFieldEnum.READ]: read },
  );
}

// Lists the dated events of the range that the member may see, earliest first.
export function listCalendar(
  accountId: string,
  range: CalendarRange,
): Promise<ApiResult<CalendarEvent[]>> {
  const query = new URLSearchParams({
    [QueryParameterEnum.FROM]: range.from,
    [QueryParameterEnum.TO]: range.to,
  });

  return apiRequest(
    HttpMethodEnum.GET,
    `/accounts/${accountId}/calendar?${query.toString()}`,
    parseCalendar,
  );
}
