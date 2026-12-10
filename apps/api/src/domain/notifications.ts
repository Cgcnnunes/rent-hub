import {
  CALENDAR_RANGE_MAXIMUM_DAYS,
  NOTICE_REMINDERS_MAXIMUM,
  NOTICE_REMINDER_DAYS_MAXIMUM,
} from '@rent-hub/contracts';
import type { NoticeReminder } from '@rent-hub/contracts';

import { addDays } from './contracts.ts';

const REMINDER_DAYS_SEPARATOR = ',';

const ID_SEPARATOR = '-';

const DATE_SEPARATOR = '-';

// The first part of a notification's identifier, which tells the kinds apart.
const NotificationIdPrefixEnum = {
  OVERDUE_RENT: 'r',
  RENEWAL_REMINDER: 'n',
} as const;

const NEXT_DAY = 1;

const LAST = -1;

function isReminderDay(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= NOTICE_REMINDER_DAYS_MAXIMUM
  );
}

// Whole numbers from 1 to 365, none repeated, at most five; an empty list turns reminders off.
export function isNoticeReminderDays(value: unknown): value is number[] {
  return (
    Array.isArray(value) &&
    value.length <= NOTICE_REMINDERS_MAXIMUM &&
    value.every(isReminderDay) &&
    new Set(value).size === value.length
  );
}

// Largest first, which is also the order the reminders come in.
export function sortReminderDays(days: readonly number[]): number[] {
  return [...days].sort((first, second) => second - first);
}

export function formatReminderDays(days: readonly number[]): string {
  return sortReminderDays(days).join(REMINDER_DAYS_SEPARATOR);
}

// Reads the stored list; anything that is not a valid list reads as no reminders.
export function parseReminderDays(text: string): number[] {
  if (text === '') return [];

  const days = text.split(REMINDER_DAYS_SEPARATOR).map(Number);

  return isNoticeReminderDays(days) ? sortReminderDays(days) : [];
}

/**
 * The reminders of a notice deadline, earliest first. A reminder has passed
 * once its day is before today: entering a deadline late shows those at once.
 */
export function noticeReminders(
  deadline: string | null,
  days: readonly number[],
  today: string,
): NoticeReminder[] {
  if (deadline === null) return [];

  return sortReminderDays(days).map((daysBefore) => {
    const date = addDays(deadline, -daysBefore);

    return { date, daysBefore, passed: date < today };
  });
}

/**
 * The reminder to show today: the last one reached, from its day up to and
 * including the deadline. A later reminder replaces an earlier one.
 */
export function currentReminder(
  deadline: string | null,
  days: readonly number[],
  today: string,
): NoticeReminder | null {
  if (deadline === null || today > deadline) return null;

  const reached = noticeReminders(deadline, days, today).filter(
    (reminder) => reminder.date <= today,
  );

  return reached.at(LAST) ?? null;
}

// Rent is overdue from the day after it is due.
export function firstOverdueDay(dueDate: string): string {
  return addDays(dueDate, NEXT_DAY);
}

// A range of calendar days, both ends included, of at most 366 days.
export function isCalendarRange(from: string, to: string): boolean {
  return from <= to && to <= addDays(from, CALENDAR_RANGE_MAXIMUM_DAYS - 1);
}

function compactDate(date: string): string {
  return date.replaceAll(DATE_SEPARATOR, '');
}

/**
 * Identifiers name what an alert is about, so the same alert keeps its
 * identifier, and its read state, for as long as it applies. A changed due
 * date or deadline makes a new alert.
 */
export function overdueRentNotificationId(
  expectedRentId: string,
  dueDate: string,
): string {
  return [
    NotificationIdPrefixEnum.OVERDUE_RENT,
    expectedRentId,
    compactDate(dueDate),
  ].join(ID_SEPARATOR);
}

export function renewalReminderNotificationId(
  contractId: string,
  deadline: string,
  daysBefore: number,
): string {
  return [
    NotificationIdPrefixEnum.RENEWAL_REMINDER,
    contractId,
    compactDate(deadline),
    daysBefore,
  ].join(ID_SEPARATOR);
}
