/** The free allowances of the Cloudflare account that the owner is warned about. */
export const UsageMeasureEnum = {
  D1_DATABASE_SIZE: 'd1DatabaseSize',
  D1_ROWS_READ: 'd1RowsRead',
  D1_ROWS_WRITTEN: 'd1RowsWritten',
  FILE_READS: 'fileReads',
  FILE_STORAGE: 'fileStorage',
  FILE_WRITES: 'fileWrites',
  WORKER_REQUESTS: 'workerRequests',
} as const;

export type UsageMeasure = (typeof UsageMeasureEnum)[keyof typeof UsageMeasureEnum];

/** How close a measure is to its allowance. */
export const UsageLevelEnum = {
  CRITICAL: 'critical',
  WARNING: 'warning',
} as const;

export type UsageLevel = (typeof UsageLevelEnum)[keyof typeof UsageLevelEnum];

// The Workers Free, D1 Free and R2 allowances; see docs/DECISIONS.md#usage-warning-thresholds. The
// database size is per database, the others are for the whole account: file storage at any moment,
// file operations per month, and the rest per day.
const D1_DATABASE_SIZE_BYTES = 500_000_000;

const D1_ROWS_READ_PER_DAY = 5_000_000;

const D1_ROWS_WRITTEN_PER_DAY = 100_000;

export const FREE_FILE_STORAGE_BYTES = 10_000_000_000;

const FILE_READS_PER_MONTH = 10_000_000;

const FILE_WRITES_PER_MONTH = 1_000_000;

const WORKER_REQUESTS_PER_DAY = 100_000;

export const FREE_ALLOWANCES: Readonly<Record<UsageMeasure, number>> = {
  [UsageMeasureEnum.D1_DATABASE_SIZE]: D1_DATABASE_SIZE_BYTES,
  [UsageMeasureEnum.D1_ROWS_READ]: D1_ROWS_READ_PER_DAY,
  [UsageMeasureEnum.D1_ROWS_WRITTEN]: D1_ROWS_WRITTEN_PER_DAY,
  [UsageMeasureEnum.FILE_READS]: FILE_READS_PER_MONTH,
  [UsageMeasureEnum.FILE_STORAGE]: FREE_FILE_STORAGE_BYTES,
  [UsageMeasureEnum.FILE_WRITES]: FILE_WRITES_PER_MONTH,
  [UsageMeasureEnum.WORKER_REQUESTS]: WORKER_REQUESTS_PER_DAY,
};

// Above these allowances Cloudflare charges; above the others it refuses the request.
const BILLED_MEASURES: readonly UsageMeasure[] = [
  UsageMeasureEnum.FILE_READS,
  UsageMeasureEnum.FILE_STORAGE,
  UsageMeasureEnum.FILE_WRITES,
];

export function isBilledMeasure(measure: UsageMeasure): boolean {
  return BILLED_MEASURES.includes(measure);
}

// Shares of an allowance, accepted by the owner on 2026-12-11.
export const WARNING_SHARE = 0.7;

export const CRITICAL_SHARE = 0.9;

export interface UsageReading {
  measure: UsageMeasure;
  /** The database a size belongs to; null for a measure of the whole account. */
  subject: string | null;
  used: number;
}

export interface UsageWarning extends UsageReading {
  allowance: number;
  level: UsageLevel;
}

export function usageLevel(used: number, allowance: number): UsageLevel | null {
  if (used >= allowance * CRITICAL_SHARE) return UsageLevelEnum.CRITICAL;

  return used >= allowance * WARNING_SHARE ? UsageLevelEnum.WARNING : null;
}

/** The readings at or above the warning share of their allowance, in the order given. */
export function usageWarnings(readings: readonly UsageReading[]): UsageWarning[] {
  return readings.flatMap((reading) => {
    const allowance = FREE_ALLOWANCES[reading.measure];

    const level = usageLevel(reading.used, allowance);

    return level === null ? [] : [{ ...reading, allowance, level }];
  });
}
