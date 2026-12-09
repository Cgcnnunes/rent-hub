import { describe, expect, it } from 'vitest';
import { SCHEDULE_ENTRIES_MAXIMUM } from '@rent-hub/contracts';

import { RENT } from '../testing/fixtures.ts';

import {
  invalidScheduleField,
  planSchedule,
  scheduledPeriods,
} from './rent-schedule.ts';
import type {
  PartialAmounts,
  ScheduleTerms,
  ScheduledPeriod,
} from './rent-schedule.ts';

const NO_PARTIAL: PartialAmounts = { first: null, last: null };

const MONTHLY: ScheduleTerms = {
  amount: RENT,
  dueDay: 8,
  dueMonth: 1,
  dueWeekday: null,
  frequency: 'monthly',
};

const WEEKLY: ScheduleTerms = {
  amount: RENT,
  dueDay: null,
  dueMonth: 1,
  dueWeekday: 5,
  frequency: 'weekly',
};

function periods(
  terms: ScheduleTerms,
  startDate: string,
  endDate: string,
  partial = NO_PARTIAL,
): ScheduledPeriod[] {
  const result = scheduledPeriods(
    terms,
    { endDate, startDate },
    partial,
    SCHEDULE_ENTRIES_MAXIMUM,
  );

  if (result === null) throw new Error('Expected periods');

  return result;
}

function brief(period: ScheduledPeriod): string {
  return `${period.startDate}..${period.endDate} due ${period.dueDate}`;
}

describe('schedule terms', () => {
  it('accepts a day of the month for month-based rent and a weekday for weekly rent', () => {
    expect(invalidScheduleField(MONTHLY)).toBeNull();
    expect(invalidScheduleField(WEEKLY)).toBeNull();
  });

  it('names the field that does not fit the frequency', () => {
    expect(invalidScheduleField({ ...MONTHLY, dueDay: null })).toBe('dueDay');
    expect(invalidScheduleField({ ...MONTHLY, dueDay: 32 })).toBe('dueDay');
    expect(invalidScheduleField({ ...MONTHLY, dueWeekday: 1 })).toBe(
      'dueWeekday',
    );
    expect(invalidScheduleField({ ...MONTHLY, dueMonth: 2 })).toBe('dueMonth');
    expect(invalidScheduleField({ ...WEEKLY, dueWeekday: 8 })).toBe(
      'dueWeekday',
    );
    expect(invalidScheduleField({ ...WEEKLY, dueDay: 1 })).toBe('dueDay');
    expect(
      invalidScheduleField({ ...MONTHLY, dueMonth: 3, frequency: 'quarterly' }),
    ).toBeNull();
    expect(
      invalidScheduleField({ ...MONTHLY, dueMonth: 4, frequency: 'quarterly' }),
    ).toBe('dueMonth');
  });
});

describe('monthly periods', () => {
  it('cover full calendar months with the chosen due day', () => {
    expect(periods(MONTHLY, '2026-01-01', '2026-03-31').map(brief)).toEqual([
      '2026-01-01..2026-01-31 due 2026-01-08',
      '2026-02-01..2026-02-28 due 2026-02-08',
      '2026-03-01..2026-03-31 due 2026-03-08',
    ]);
  });

  it('use the last day of a month that lacks the chosen day and return to it afterwards', () => {
    const due = periods(
      { ...MONTHLY, dueDay: 31 },
      '2026-01-01',
      '2026-04-30',
    ).map((period) => period.dueDate);

    expect(due).toEqual([
      '2026-01-31',
      '2026-02-28',
      '2026-03-31',
      '2026-04-30',
    ]);
  });

  it('use 29 February in a leap year', () => {
    const [february] = periods(
      { ...MONTHLY, dueDay: 30 },
      '2028-02-01',
      '2028-02-29',
    );

    expect(brief(february)).toBe('2028-02-01..2028-02-29 due 2028-02-29');
  });

  it('mark a partial first and last month and keep the due date of the full month', () => {
    const result = periods(MONTHLY, '2026-01-15', '2026-03-10');

    expect(result.map(brief)).toEqual([
      '2026-01-15..2026-01-31 due 2026-01-08',
      '2026-02-01..2026-02-28 due 2026-02-08',
      '2026-03-01..2026-03-10 due 2026-03-08',
    ]);
    expect(result.map((period) => period.isPartial)).toEqual([
      true,
      false,
      true,
    ]);
  });

  it('suggest the full amount for partial periods unless another was agreed', () => {
    expect(
      periods(MONTHLY, '2026-01-15', '2026-03-10').map(
        (period) => period.amount,
      ),
    ).toEqual([RENT, RENT, RENT]);
    expect(
      periods(MONTHLY, '2026-01-15', '2026-03-10', {
        first: 27_000,
        last: 16_000,
      }).map((period) => period.amount),
    ).toEqual([27_000, RENT, 16_000]);
  });

  it('ignore an agreed partial amount when the period is complete', () => {
    expect(
      periods(MONTHLY, '2026-01-01', '2026-02-28', {
        first: 1,
        last: 2,
      }).map((period) => period.amount),
    ).toEqual([RENT, RENT]);
  });

  it('use the first agreed amount when one partial period is both first and last', () => {
    expect(
      periods(MONTHLY, '2026-01-10', '2026-01-20', {
        first: 100,
        last: 200,
      }).map((period) => period.amount),
    ).toEqual([100]);
  });

  it('cross a year boundary', () => {
    expect(periods(MONTHLY, '2026-12-01', '2027-01-31').map(brief)).toEqual([
      '2026-12-01..2026-12-31 due 2026-12-08',
      '2027-01-01..2027-01-31 due 2027-01-08',
    ]);
  });
});

describe('weekly periods', () => {
  it('run from Monday to Sunday with the chosen weekday', () => {
    // 2026-03-02 is a Monday.
    expect(periods(WEEKLY, '2026-03-02', '2026-03-15').map(brief)).toEqual([
      '2026-03-02..2026-03-08 due 2026-03-06',
      '2026-03-09..2026-03-15 due 2026-03-13',
    ]);
  });

  it('keep a due weekday that falls before the contract starts in a partial first week', () => {
    // The contract starts on a Thursday and the rent is due on Mondays.
    const result = periods(
      { ...WEEKLY, dueWeekday: 1 },
      '2026-03-05',
      '2026-03-10',
    );

    expect(result.map(brief)).toEqual([
      '2026-03-05..2026-03-08 due 2026-03-02',
      '2026-03-09..2026-03-10 due 2026-03-09',
    ]);
    expect(result.map((period) => period.isPartial)).toEqual([true, true]);
  });

  it('treat Sunday as the last day of the week', () => {
    expect(
      periods({ ...WEEKLY, dueWeekday: 7 }, '2026-03-08', '2026-03-08').map(
        brief,
      ),
    ).toEqual(['2026-03-08..2026-03-08 due 2026-03-08']);
  });

  it('cross a year boundary inside one week', () => {
    expect(periods(WEEKLY, '2026-12-28', '2027-01-03').map(brief)).toEqual([
      '2026-12-28..2027-01-03 due 2027-01-01',
    ]);
  });
});

describe('longer periods', () => {
  it('follow calendar quarters with the due month counted inside each quarter', () => {
    const terms: ScheduleTerms = {
      ...MONTHLY,
      dueDay: 31,
      dueMonth: 2,
      frequency: 'quarterly',
    };

    expect(periods(terms, '2026-02-15', '2026-09-30').map(brief)).toEqual([
      '2026-02-15..2026-03-31 due 2026-02-28',
      '2026-04-01..2026-06-30 due 2026-05-31',
      '2026-07-01..2026-09-30 due 2026-08-31',
    ]);
  });

  it('follow January to June and July to December for half-years', () => {
    const terms: ScheduleTerms = { ...MONTHLY, frequency: 'semiannual' };

    expect(periods(terms, '2026-03-01', '2027-02-28').map(brief)).toEqual([
      '2026-03-01..2026-06-30 due 2026-01-08',
      '2026-07-01..2026-12-31 due 2026-07-08',
      '2027-01-01..2027-02-28 due 2027-01-08',
    ]);
  });

  it('follow calendar years and keep a due date after the contract ends in a partial year', () => {
    const terms: ScheduleTerms = {
      ...MONTHLY,
      dueDay: 30,
      dueMonth: 12,
      frequency: 'yearly',
    };

    expect(periods(terms, '2026-01-01', '2027-06-30').map(brief)).toEqual([
      '2026-01-01..2026-12-31 due 2026-12-30',
      '2027-01-01..2027-06-30 due 2027-12-30',
    ]);
  });
});

describe('the limit', () => {
  it('returns null when the schedule has more periods than allowed', () => {
    const range = { endDate: '2026-03-31', startDate: '2026-01-01' };

    expect(scheduledPeriods(MONTHLY, range, NO_PARTIAL, 3)).toHaveLength(3);
    expect(scheduledPeriods(MONTHLY, range, NO_PARTIAL, 2)).toBeNull();
  });
});

describe('planning', () => {
  const quarter = periods(MONTHLY, '2026-01-01', '2026-03-31');

  const none = { deleted: [], kept: [], suppressed: [] };

  it('creates every period when nothing holds them', () => {
    expect(planSchedule(quarter, none)).toEqual({
      entries: quarter,
      skipped: [],
    });
  });

  it('skips a period that already has an entry and names it', () => {
    const plan = planSchedule(quarter, {
      ...none,
      kept: [
        {
          endDate: '2026-02-28',
          expectedRentId: 'february',
          startDate: '2026-02-01',
        },
      ],
    });

    expect(plan.entries.map((period) => period.startDate)).toEqual([
      '2026-01-01',
      '2026-03-01',
    ]);
    expect(plan.skipped).toEqual([
      {
        endDate: '2026-02-28',
        expectedRentId: 'february',
        reason: 'existing',
        startDate: '2026-02-01',
      },
    ]);
  });

  it('flags every period that an entry with other dates overlaps', () => {
    const plan = planSchedule(quarter, {
      ...none,
      kept: [
        {
          endDate: '2026-02-14',
          expectedRentId: 'odd',
          startDate: '2026-01-15',
        },
      ],
    });

    expect(plan.entries.map((period) => period.startDate)).toEqual([
      '2026-03-01',
    ]);
    expect(plan.skipped.map((skipped) => skipped.reason)).toEqual([
      'overlapping',
      'overlapping',
    ]);
  });

  it('skips periods touched by a deleted entry or a suppressed period', () => {
    const plan = planSchedule(quarter, {
      deleted: [
        {
          endDate: '2026-01-31',
          expectedRentId: 'gone',
          startDate: '2026-01-01',
        },
      ],
      kept: [],
      suppressed: [
        {
          endDate: '2026-03-31',
          expectedRentId: null,
          startDate: '2026-03-01',
        },
      ],
    });

    expect(plan.entries.map((period) => period.startDate)).toEqual([
      '2026-02-01',
    ]);
    expect(plan.skipped).toEqual([
      {
        endDate: '2026-01-31',
        expectedRentId: 'gone',
        reason: 'deleted',
        startDate: '2026-01-01',
      },
      {
        endDate: '2026-03-31',
        expectedRentId: null,
        reason: 'suppressed',
        startDate: '2026-03-01',
      },
    ]);
  });
});
