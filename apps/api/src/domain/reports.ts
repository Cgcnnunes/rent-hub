import {
  MONTHS_PER_YEAR,
  REPORT_YEAR_MAXIMUM,
  REPORT_YEAR_MINIMUM,
} from '@rent-hub/contracts';
import type { DatePeriod } from '@rent-hub/contracts';

import { addDays } from './contracts.ts';

const YEAR_START = '-01-01';

const YEAR_END = '-12-31';

const YEAR_PATTERN = /^\d{4}$/;

// The length of YYYY-MM.
const MONTH_LENGTH = 7;

const MONTH_DIGITS = 2;

const PADDING = '0';

const NEXT_DAY = 1;

const DAY_BEFORE = -1;

/** The year a report query names, or null when it is not a supported year. */
export function reportYear(text: string): number | null {
  if (!YEAR_PATTERN.test(text)) return null;

  const year = Number(text);

  return year >= REPORT_YEAR_MINIMUM && year <= REPORT_YEAR_MAXIMUM
    ? year
    : null;
}

/** Every day of the calendar year. */
export function yearPeriod(year: number): DatePeriod {
  return { endDate: `${year}${YEAR_END}`, startDate: `${year}${YEAR_START}` };
}

/** The month of a calendar day, as YYYY-MM. */
export function monthOf(date: string): string {
  return date.slice(0, MONTH_LENGTH);
}

/** The twelve months of the year, as YYYY-MM, in order. */
export function monthsOf(year: number): string[] {
  return Array.from(
    { length: MONTHS_PER_YEAR },
    (_, index) =>
      `${year}-${String(index + NEXT_DAY).padStart(MONTH_DIGITS, PADDING)}`,
  );
}

/** The days both periods share, or null when they share none. */
export function overlap(
  first: DatePeriod,
  second: DatePeriod,
): DatePeriod | null {
  const startDate =
    first.startDate > second.startDate ? first.startDate : second.startDate;

  const endDate =
    first.endDate < second.endDate ? first.endDate : second.endDate;

  return startDate <= endDate ? { endDate, startDate } : null;
}

/**
 * The spans of the range that none of the covered periods touches, earliest
 * first. Covered periods may overlap each other and reach outside the range.
 */
export function uncoveredSpans(
  range: DatePeriod,
  covered: readonly DatePeriod[],
): DatePeriod[] {
  const sorted = [...covered].sort((first, second) =>
    first.startDate.localeCompare(second.startDate),
  );

  const spans: DatePeriod[] = [];

  let next = range.startDate;

  for (const period of sorted) {
    if (next > range.endDate) break;

    if (period.endDate < next) continue;

    if (period.startDate > next) {
      const endDate = addDays(period.startDate, DAY_BEFORE);

      spans.push({
        endDate: endDate < range.endDate ? endDate : range.endDate,
        startDate: next,
      });
    }

    next = addDays(period.endDate, NEXT_DAY);
  }

  if (next <= range.endDate) {
    spans.push({ endDate: range.endDate, startDate: next });
  }

  return spans;
}
