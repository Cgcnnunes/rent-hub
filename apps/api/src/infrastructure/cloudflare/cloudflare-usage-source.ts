import type { UsageSource } from '../../application/usage/index.ts';
import { UsageMeasureEnum } from '../../domain/index.ts';
import type { UsageReading } from '../../domain/index.ts';

import { GROUP_LIMIT, count, groups, property, queryAccount } from './cloudflare-analytics.ts';
import type { Fetcher } from './cloudflare-analytics.ts';
import { readFileUsage } from './cloudflare-file-usage.ts';

// One request for the whole account: D1 rows and sizes are per UTC date, Worker requests per
// moment, so the day is also given as the half-open range [start, end). Checked against the
// account on 2026-12-11 with a token holding only Account Analytics Read.
const USAGE_QUERY = `query Usage($account: string!, $day: Date!, $start: Time!, $end: Time!) {
  viewer {
    accounts(filter: { accountTag: $account }) {
      rows: d1AnalyticsAdaptiveGroups(limit: ${GROUP_LIMIT}, filter: { date: $day }) {
        sum { rowsRead rowsWritten }
      }
      sizes: d1StorageAdaptiveGroups(limit: ${GROUP_LIMIT}, filter: { date: $day }) {
        max { databaseSizeBytes }
        dimensions { databaseId }
      }
      workers: workersInvocationsAdaptive(limit: ${GROUP_LIMIT}, filter: { datetime_geq: $start, datetime_lt: $end }) {
        sum { requests }
      }
    }
  }
}`;

const START_OF_DAY = 'T00:00:00Z';

// The names in the answer to USAGE_QUERY, including its aliases.
const FieldEnum = {
  DATABASE_ID: 'databaseId',
  DATABASE_SIZE: 'databaseSizeBytes',
  DIMENSIONS: 'dimensions',
  MAX: 'max',
  REQUESTS: 'requests',
  ROWS: 'rows',
  ROWS_READ: 'rowsRead',
  ROWS_WRITTEN: 'rowsWritten',
  SIZES: 'sizes',
  SUM: 'sum',
  WORKERS: 'workers',
} as const;

// Sums one field of a node's groups; a day without activity has no group.
function total(node: unknown, field: string): number {
  return groups(node).reduce<number>(
    (sum, group) => sum + count(property(property(group, FieldEnum.SUM), field)),
    0,
  );
}

function nextDay(day: string): string {
  const date = new Date(`${day}${START_OF_DAY}`);

  date.setUTCDate(date.getUTCDate() + 1);

  return date.toISOString().slice(0, day.length);
}

function readingsOf(account: unknown): UsageReading[] {
  const sizes = groups(property(account, FieldEnum.SIZES)).map((group) => {
    const subject = property(property(group, FieldEnum.DIMENSIONS), FieldEnum.DATABASE_ID);

    return {
      measure: UsageMeasureEnum.D1_DATABASE_SIZE,
      subject: typeof subject === 'string' ? subject : null,
      used: count(property(property(group, FieldEnum.MAX), FieldEnum.DATABASE_SIZE)),
    };
  });

  return [
    {
      measure: UsageMeasureEnum.WORKER_REQUESTS,
      subject: null,
      used: total(property(account, FieldEnum.WORKERS), FieldEnum.REQUESTS),
    },
    {
      measure: UsageMeasureEnum.D1_ROWS_READ,
      subject: null,
      used: total(property(account, FieldEnum.ROWS), FieldEnum.ROWS_READ),
    },
    {
      measure: UsageMeasureEnum.D1_ROWS_WRITTEN,
      subject: null,
      used: total(property(account, FieldEnum.ROWS), FieldEnum.ROWS_WRITTEN),
    },
    ...sizes,
  ];
}

export interface CloudflareUsageAccount {
  accountId: string;
  apiToken: string;
  /** Whether the account stores files in R2; only then is their usage asked for. */
  files: boolean;
}

/**
 * Reads the account's usage from Cloudflare's GraphQL Analytics API. These figures are Cloudflare's
 * analytics, not its billing records, so they are close to the counted usage but not identical.
 */
export function createCloudflareUsageSource(
  { accountId, apiToken, files }: CloudflareUsageAccount,
  fetcher: Fetcher,
): UsageSource {
  return {
    async readDay(day) {
      const period = {
        account: accountId,
        end: `${nextDay(day)}${START_OF_DAY}`,
        start: `${day}${START_OF_DAY}`,
      };

      const readings = readingsOf(
        await queryAccount(fetcher, apiToken, USAGE_QUERY, { ...period, day }),
      );

      return files ? [...readings, ...(await readFileUsage(fetcher, apiToken, period))] : readings;
    },
  };
}
