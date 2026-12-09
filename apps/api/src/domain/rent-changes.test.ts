import { describe, expect, it } from 'vitest';

import { NEW_RENT, RENT } from '../testing/fixtures.ts';

import { amountOn, planRentChange } from './rent-changes.ts';
import type { ChangeCandidate } from './rent-changes.ts';
import { scheduledPeriods } from './rent-schedule.ts';

const JUNE = { amount: NEW_RENT, effectiveDate: '2026-06-01' };

const OCTOBER = { amount: 60_000, effectiveDate: '2026-10-01' };

function entry(
  id: string,
  startDate: string,
  overrides: Partial<ChangeCandidate> = {},
): ChangeCandidate {
  return {
    amount: RENT,
    endDate: startDate,
    hasActivity: false,
    id,
    startDate,
    ...overrides,
  };
}

describe('the ongoing rent on a day', () => {
  it('is the base amount before any change takes effect', () => {
    expect(amountOn(RENT, [JUNE], '2026-05-31')).toBe(RENT);
    expect(amountOn(null, [JUNE], '2026-05-31')).toBeNull();
    expect(amountOn(RENT, [], '2026-05-31')).toBe(RENT);
  });

  it('is the changed amount from the effective date on', () => {
    expect(amountOn(RENT, [JUNE], '2026-06-01')).toBe(NEW_RENT);
    expect(amountOn(null, [JUNE], '2026-12-31')).toBe(NEW_RENT);
  });

  it('is the latest change in effect, whatever their order', () => {
    expect(amountOn(RENT, [OCTOBER, JUNE], '2026-09-30')).toBe(NEW_RENT);
    expect(amountOn(RENT, [OCTOBER, JUNE], '2026-10-01')).toBe(60_000);
    expect(amountOn(RENT, [JUNE, OCTOBER], '2026-10-01')).toBe(60_000);
  });
});

describe('planning a rent change', () => {
  it('rewrites entries that start on or after the effective date', () => {
    const plan = planRentChange(
      [entry('may', '2026-05-01'), entry('june', '2026-06-01')],
      '2026-06-01',
      NEW_RENT,
      RENT,
    );

    expect(plan.updates.map((update) => update.id)).toEqual(['june']);
    expect(plan.skipped).toEqual([]);
  });

  it('leaves an entry that starts before the effective date, even when it ends after it', () => {
    const plan = planRentChange(
      [entry('june', '2026-06-01', { endDate: '2026-06-30' })],
      '2026-06-15',
      NEW_RENT,
      RENT,
    );

    expect(plan).toEqual({ skipped: [], updates: [] });
  });

  it('never rewrites an entry with receipts or reductions', () => {
    const plan = planRentChange(
      [entry('paid', '2026-07-01', { hasActivity: true })],
      '2026-06-01',
      NEW_RENT,
      RENT,
    );

    expect(plan.updates).toEqual([]);
    expect(plan.skipped.map((skipped) => skipped.reason)).toEqual([
      'has_activity',
    ]);
  });

  it('flags an entry whose amount was agreed separately', () => {
    const plan = planRentChange(
      [entry('agreed', '2026-07-01', { amount: 30_000 })],
      '2026-06-01',
      NEW_RENT,
      RENT,
    );

    expect(plan.skipped.map((skipped) => skipped.reason)).toEqual([
      'different_amount',
    ]);
  });

  it('rewrites every unpaid entry when no previous amount is known', () => {
    const plan = planRentChange(
      [entry('any', '2026-07-01', { amount: 30_000 })],
      '2026-06-01',
      NEW_RENT,
      null,
    );

    expect(plan.updates.map((update) => update.id)).toEqual(['any']);
  });

  it('ignores an entry that already has the new amount', () => {
    const plan = planRentChange(
      [entry('done', '2026-07-01', { amount: NEW_RENT, hasActivity: true })],
      '2026-06-01',
      NEW_RENT,
      RENT,
    );

    expect(plan).toEqual({ skipped: [], updates: [] });
  });
});

describe('scheduled periods with rent changes', () => {
  it('take the changed amount from the period that starts on the effective date', () => {
    const periods = scheduledPeriods(
      {
        amount: RENT,
        dueDay: 8,
        dueMonth: 1,
        dueWeekday: null,
        frequency: 'monthly',
      },
      { endDate: '2026-07-31', startDate: '2026-04-15' },
      { first: 20_000, last: null },
      12,
      [{ amount: NEW_RENT, effectiveDate: '2026-06-15' }],
    );

    expect(periods?.map((period) => period.amount)).toEqual([
      20_000,
      RENT,
      RENT,
      NEW_RENT,
    ]);
  });
});
