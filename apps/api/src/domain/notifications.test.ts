import { describe, expect, it } from 'vitest';

import {
  currentReminder,
  firstOverdueDay,
  formatReminderDays,
  isCalendarRange,
  isNoticeReminderDays,
  noticeReminders,
  overdueRentNotificationId,
  parseReminderDays,
  renewalReminderNotificationId,
} from './notifications.ts';

const DEADLINE = '2026-09-30';
const DEFAULT_DAYS = [60, 30, 7];

describe('notice reminder days', () => {
  it('accepts up to five different whole days from 1 to 365, or none', () => {
    expect(isNoticeReminderDays(DEFAULT_DAYS)).toBe(true);
    expect(isNoticeReminderDays([])).toBe(true);
    expect(isNoticeReminderDays([1, 365])).toBe(true);
    expect(isNoticeReminderDays([90, 60, 30, 14, 7])).toBe(true);

    for (const invalid of [
      [0],
      [366],
      [1.5],
      ['7'],
      [7, 7],
      [90, 60, 30, 14, 7, 1],
      null,
      '60,30,7',
    ]) {
      expect(isNoticeReminderDays(invalid)).toBe(false);
    }
  });

  it('stores them largest first and reads anything else as no reminders', () => {
    expect(formatReminderDays([7, 60, 30])).toBe('60,30,7');
    expect(parseReminderDays('60,30,7')).toEqual(DEFAULT_DAYS);
    expect(parseReminderDays('7,60')).toEqual([60, 7]);
    expect(parseReminderDays('')).toEqual([]);
    expect(parseReminderDays('0,7')).toEqual([]);
    expect(parseReminderDays('7,,30')).toEqual([]);
  });
});

describe('notice reminders', () => {
  it('lists each reminder earliest first and marks the ones already passed', () => {
    expect(noticeReminders(DEADLINE, DEFAULT_DAYS, '2026-08-31')).toEqual([
      { date: '2026-08-01', daysBefore: 60, passed: true },
      { date: '2026-08-31', daysBefore: 30, passed: false },
      { date: '2026-09-23', daysBefore: 7, passed: false },
    ]);
    expect(noticeReminders(null, DEFAULT_DAYS, '2026-08-31')).toEqual([]);
    expect(noticeReminders(DEADLINE, [], '2026-08-31')).toEqual([]);
  });

  it('shows the last reminder reached until the deadline has passed', () => {
    const shown = (today: string): number | null =>
      currentReminder(DEADLINE, DEFAULT_DAYS, today)?.daysBefore ?? null;

    expect(shown('2026-07-31')).toBeNull();
    expect(shown('2026-08-01')).toBe(60);
    expect(shown('2026-08-30')).toBe(60);
    expect(shown('2026-08-31')).toBe(30);
    expect(shown('2026-09-23')).toBe(7);
    expect(shown(DEADLINE)).toBe(7);
    expect(shown('2026-10-01')).toBeNull();
    expect(currentReminder(DEADLINE, [], DEADLINE)).toBeNull();
    expect(currentReminder(null, DEFAULT_DAYS, DEADLINE)).toBeNull();
  });
});

describe('dates and identifiers of alerts', () => {
  it('makes rent overdue from the next calendar day', () => {
    expect(firstOverdueDay('2026-02-28')).toBe('2026-03-01');
    expect(firstOverdueDay('2028-02-28')).toBe('2028-02-29');
    expect(firstOverdueDay('2026-12-31')).toBe('2027-01-01');
  });

  it('accepts calendar ranges of one to 366 days in order', () => {
    expect(isCalendarRange('2026-03-01', '2026-03-01')).toBe(true);
    expect(isCalendarRange('2028-01-01', '2028-12-31')).toBe(true);
    expect(isCalendarRange('2026-01-01', '2027-01-01')).toBe(true);
    expect(isCalendarRange('2026-01-01', '2027-01-02')).toBe(false);
    expect(isCalendarRange('2026-03-02', '2026-03-01')).toBe(false);
  });

  it('names an alert by its record and dates, within the identifier limit', () => {
    const recordId = '0f8fad5b-d9cb-469f-a165-70867728950e';

    const overdue = overdueRentNotificationId(recordId, '2026-02-08');

    const reminder = renewalReminderNotificationId(recordId, DEADLINE, 365);

    expect(overdue).toBe(`r-${recordId}-20260208`);
    expect(reminder).toBe(`n-${recordId}-20260930-365`);

    for (const id of [overdue, reminder]) {
      expect(id).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
    }
  });
});
