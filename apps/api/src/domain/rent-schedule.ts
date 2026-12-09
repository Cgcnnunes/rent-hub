import {
  DUE_DAY_MAXIMUM,
  DUE_DAY_MINIMUM,
  FIRST_DUE_MONTH,
  RENT_PERIOD_MONTHS,
  RentFrequencyEnum,
  WEEKDAY_MAXIMUM,
  WEEKDAY_MINIMUM,
} from '@rent-hub/contracts';
import type {
  DatePeriod,
  RentFrequency,
  RentSkipReason,
} from '@rent-hub/contracts';

import { addDays, addMonths } from './contracts.ts';
import { amountOn } from './rent-changes.ts';
import type { AmountChange } from './rent-changes.ts';

const LAST = -1;

const LAST_DAY_OF_WEEK_OFFSET = 6;

const DAY_BEFORE = -1;

const NEXT = 1;

const SUNDAY = 0;

const YEAR_END = 4;

const MONTH_START = 5;

const MONTH_END = 7;

const DAY_START = 8;

const DAY_LENGTH = 2;

const FIRST_DAY = '01';

const PADDING = '0';

export interface ScheduleTerms {
  amount: number;
  dueDay: number | null;
  dueMonth: number;
  dueWeekday: number | null;
  frequency: RentFrequency;
}

// The amounts agreed for a partial first or last period; null keeps the full amount.
export interface PartialAmounts {
  first: number | null;
  last: number | null;
}

export interface ScheduledPeriod extends DatePeriod {
  amount: number;
  dueDate: string;
  isPartial: boolean;
}

export interface HeldPeriod extends DatePeriod {
  expectedRentId: string | null;
}

export interface PeriodsHeld {
  deleted: HeldPeriod[];
  kept: HeldPeriod[];
  suppressed: HeldPeriod[];
}

export interface SkippedPeriod extends HeldPeriod {
  reason: RentSkipReason;
}

export interface SchedulePlan {
  entries: ScheduledPeriod[];
  skipped: SkippedPeriod[];
}

function isWholeBetween(
  value: number | null,
  minimum: number,
  maximum: number,
): value is number {
  return (
    value !== null &&
    Number.isInteger(value) &&
    value >= minimum &&
    value <= maximum
  );
}

/**
 * The name of the field that makes these terms unusable, or null. Weekly rent
 * names a weekday; every other frequency names a day of the month and the
 * month of its calendar period.
 */
export function invalidScheduleField(terms: ScheduleTerms): string | null {
  if (terms.frequency === RentFrequencyEnum.WEEKLY) {
    if (terms.dueDay !== null) return 'dueDay';

    if (terms.dueMonth !== FIRST_DUE_MONTH) return 'dueMonth';

    return isWholeBetween(terms.dueWeekday, WEEKDAY_MINIMUM, WEEKDAY_MAXIMUM)
      ? null
      : 'dueWeekday';
  }

  if (terms.dueWeekday !== null) return 'dueWeekday';

  if (!isWholeBetween(terms.dueDay, DUE_DAY_MINIMUM, DUE_DAY_MAXIMUM)) {
    return 'dueDay';
  }

  return isWholeBetween(
    terms.dueMonth,
    FIRST_DUE_MONTH,
    RENT_PERIOD_MONTHS[terms.frequency],
  )
    ? null
    : 'dueMonth';
}

// Monday is 1 and Sunday is 7.
function weekday(date: string): number {
  const sundayFirst = new Date(`${date}T00:00:00.000Z`).getUTCDay();

  return sundayFirst === SUNDAY ? WEEKDAY_MAXIMUM : sundayFirst;
}

function lastDayOfMonth(firstDay: string): number {
  const last = addDays(addMonths(firstDay, NEXT), DAY_BEFORE);

  return Number(last.slice(DAY_START));
}

interface CalendarPeriod extends DatePeriod {
  dueDate: string;
}

function weekOf(date: string, dueWeekday: number): CalendarPeriod {
  const monday = addDays(date, WEEKDAY_MINIMUM - weekday(date));

  return {
    dueDate: addDays(monday, dueWeekday - WEEKDAY_MINIMUM),
    endDate: addDays(monday, LAST_DAY_OF_WEEK_OFFSET),
    startDate: monday,
  };
}

// Calendar months, quarters, half-years, and years: a period of N months starts in a month that N divides.
function monthsOf(
  date: string,
  months: number,
  dueMonth: number,
  dueDay: number,
): CalendarPeriod {
  const month = Number(date.slice(MONTH_START, MONTH_END));

  const firstMonth = month - ((month - FIRST_DUE_MONTH) % months);

  const startDate = `${date.slice(0, YEAR_END)}-${String(firstMonth).padStart(DAY_LENGTH, PADDING)}-${FIRST_DAY}`;

  const dueMonthStart = addMonths(startDate, dueMonth - FIRST_DUE_MONTH);

  const day = Math.min(dueDay, lastDayOfMonth(dueMonthStart));

  return {
    dueDate: `${dueMonthStart.slice(0, DAY_START)}${String(day).padStart(DAY_LENGTH, PADDING)}`,
    endDate: addDays(addMonths(startDate, months), DAY_BEFORE),
    startDate,
  };
}

function calendarPeriod(terms: ScheduleTerms, date: string): CalendarPeriod {
  if (terms.frequency === RentFrequencyEnum.WEEKLY) {
    return weekOf(date, terms.dueWeekday ?? WEEKDAY_MINIMUM);
  }

  return monthsOf(
    date,
    RENT_PERIOD_MONTHS[terms.frequency],
    terms.dueMonth,
    terms.dueDay ?? DUE_DAY_MINIMUM,
  );
}

/**
 * The rent periods of a schedule over the given days, or null when there are
 * more than the limit. Each period is the part of a calendar period that the
 * days cover; its due date stays where the full calendar period puts it, even
 * outside the covered days. A period that starts once a rent change is in
 * effect has the amount of that change.
 */
export function scheduledPeriods(
  terms: ScheduleTerms,
  range: DatePeriod,
  partial: PartialAmounts,
  limit: number,
  changes: AmountChange[] = [],
): ScheduledPeriod[] | null {
  const periods: ScheduledPeriod[] = [];

  let cursor = range.startDate;

  while (cursor <= range.endDate) {
    if (periods.length === limit) return null;

    const calendar = calendarPeriod(terms, cursor);

    const startDate =
      calendar.startDate < range.startDate
        ? range.startDate
        : calendar.startDate;

    const endDate =
      calendar.endDate > range.endDate ? range.endDate : calendar.endDate;

    periods.push({
      amount: amountOn(terms.amount, changes, startDate) ?? terms.amount,
      dueDate: calendar.dueDate,
      endDate,
      isPartial:
        startDate !== calendar.startDate || endDate !== calendar.endDate,
      startDate,
    });

    cursor = addDays(calendar.endDate, NEXT);
  }

  const first = periods.at(0);

  const last = periods.at(LAST);

  if (last?.isPartial && partial.last !== null) last.amount = partial.last;

  if (first?.isPartial && partial.first !== null) first.amount = partial.first;

  return periods;
}

function overlaps(first: DatePeriod, second: DatePeriod): boolean {
  return first.startDate <= second.endDate && second.startDate <= first.endDate;
}

function isSame(first: DatePeriod, second: DatePeriod): boolean {
  return (
    first.startDate === second.startDate && first.endDate === second.endDate
  );
}

function skipReason(
  period: DatePeriod,
  held: PeriodsHeld,
): SkippedPeriod | null {
  const skip = (
    holder: HeldPeriod | undefined,
    reason: RentSkipReason,
  ): SkippedPeriod | null =>
    holder
      ? {
          endDate: period.endDate,
          expectedRentId: holder.expectedRentId,
          reason,
          startDate: period.startDate,
        }
      : null;

  return (
    skip(
      held.kept.find((other) => isSame(other, period)),
      'existing',
    ) ??
    skip(
      held.deleted.find((other) => overlaps(other, period)),
      'deleted',
    ) ??
    skip(
      held.suppressed.find((other) => overlaps(other, period)),
      'suppressed',
    ) ??
    skip(
      held.kept.find((other) => overlaps(other, period)),
      'overlapping',
    )
  );
}

/**
 * Splits the periods of a schedule into those to create and those to leave
 * alone. A period is left alone when an entry already has it, when a deleted
 * entry that can still be restored or a suppressed period touches it, or when
 * a kept entry covers some of the same days under different dates.
 */
export function planSchedule(
  periods: ScheduledPeriod[],
  held: PeriodsHeld,
): SchedulePlan {
  const plan: SchedulePlan = { entries: [], skipped: [] };

  for (const period of periods) {
    const skipped = skipReason(period, held);

    if (skipped) plan.skipped.push(skipped);
    else plan.entries.push(period);
  }

  return plan;
}
