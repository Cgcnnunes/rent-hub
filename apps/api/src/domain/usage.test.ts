import { describe, expect, it } from 'vitest';

import {
  FREE_ALLOWANCES,
  UsageLevelEnum,
  UsageMeasureEnum,
  usageLevel,
  usageWarnings,
} from './usage.ts';

describe('usage levels', () => {
  it('warns from 70% and turns critical from 90% of an allowance', () => {
    expect(usageLevel(69_999, 100_000)).toBeNull();
    expect(usageLevel(70_000, 100_000)).toBe(UsageLevelEnum.WARNING);
    expect(usageLevel(89_999, 100_000)).toBe(UsageLevelEnum.WARNING);
    expect(usageLevel(90_000, 100_000)).toBe(UsageLevelEnum.CRITICAL);
    expect(usageLevel(120_000, 100_000)).toBe(UsageLevelEnum.CRITICAL);
  });
});

describe('usage warnings', () => {
  it('keeps only the readings near their free allowance, with the allowance and level', () => {
    const warnings = usageWarnings([
      {
        measure: UsageMeasureEnum.WORKER_REQUESTS,
        subject: null,
        used: 271,
      },
      {
        measure: UsageMeasureEnum.D1_ROWS_WRITTEN,
        subject: null,
        used: 75_000,
      },
      {
        measure: UsageMeasureEnum.D1_DATABASE_SIZE,
        subject: 'db-1',
        used: 460_000_000,
      },
    ]);

    expect(warnings).toEqual([
      {
        allowance: FREE_ALLOWANCES[UsageMeasureEnum.D1_ROWS_WRITTEN],
        level: UsageLevelEnum.WARNING,
        measure: UsageMeasureEnum.D1_ROWS_WRITTEN,
        subject: null,
        used: 75_000,
      },
      {
        allowance: FREE_ALLOWANCES[UsageMeasureEnum.D1_DATABASE_SIZE],
        level: UsageLevelEnum.CRITICAL,
        measure: UsageMeasureEnum.D1_DATABASE_SIZE,
        subject: 'db-1',
        used: 460_000_000,
      },
    ]);
  });
});
