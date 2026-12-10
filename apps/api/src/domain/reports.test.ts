import { describe, expect, it } from 'vitest';

import {
  monthOf,
  monthsOf,
  overlap,
  reportYear,
  uncoveredSpans,
  yearPeriod,
} from './reports.ts';

const YEAR = { endDate: '2026-12-31', startDate: '2026-01-01' };

function period(startDate: string, endDate: string) {
  return { endDate, startDate };
}

describe('report years', () => {
  it('accepts four-digit years from 2000 to 2100', () => {
    expect(reportYear('2026')).toBe(2026);
    expect(reportYear('2000')).toBe(2000);
    expect(reportYear('2100')).toBe(2100);

    for (const invalid of ['1999', '2101', '26', '2026.0', ' 2026', 'abcd']) {
      expect(reportYear(invalid)).toBeNull();
    }
  });

  it('covers every day and month of the year', () => {
    expect(yearPeriod(2028)).toEqual(period('2028-01-01', '2028-12-31'));
    expect(monthsOf(2026)).toHaveLength(12);
    expect(monthsOf(2026).at(0)).toBe('2026-01');
    expect(monthsOf(2026).at(-1)).toBe('2026-12');
    expect(monthOf('2026-02-28')).toBe('2026-02');
  });
});

describe('overlap', () => {
  it('keeps the shared days, both ends included', () => {
    expect(overlap(YEAR, period('2025-12-01', '2026-01-31'))).toEqual(
      period('2026-01-01', '2026-01-31'),
    );
    expect(overlap(YEAR, period('2026-12-31', '2027-01-30'))).toEqual(
      period('2026-12-31', '2026-12-31'),
    );
    expect(overlap(YEAR, period('2027-01-01', '2027-01-31'))).toBeNull();
  });
});

describe('uncovered spans', () => {
  it('finds the days no period covers, earliest first', () => {
    expect(
      uncoveredSpans(YEAR, [
        period('2026-03-01', '2026-03-31'),
        period('2026-01-01', '2026-01-31'),
      ]),
    ).toEqual([
      period('2026-02-01', '2026-02-28'),
      period('2026-04-01', '2026-12-31'),
    ]);
  });

  it('ignores overlapping covers and covers outside the range', () => {
    expect(
      uncoveredSpans(period('2026-01-01', '2026-03-31'), [
        period('2025-12-01', '2026-01-31'),
        period('2026-01-15', '2026-02-15'),
        period('2026-02-16', '2026-04-30'),
      ]),
    ).toEqual([]);
  });

  it('reports a single uncovered day and a range with no cover', () => {
    expect(
      uncoveredSpans(period('2026-01-01', '2026-01-31'), [
        period('2026-01-01', '2026-01-14'),
        period('2026-01-16', '2026-01-31'),
      ]),
    ).toEqual([period('2026-01-15', '2026-01-15')]);
    expect(uncoveredSpans(YEAR, [])).toEqual([YEAR]);
  });
});
