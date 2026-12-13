import { UsageMeasureEnum } from '../../domain/index.ts';
import type { UsageReading } from '../../domain/index.ts';

import { GROUP_LIMIT, count, groups, property, queryAccount } from './cloudflare-analytics.ts';
import type { Fetcher } from './cloudflare-analytics.ts';

// Storage is the largest size of each bucket during the day. Operations are counted from the first
// of the month, because their allowance is monthly. The field names come from Cloudflare's R2
// metrics page, read on 2026-12-13; the query has not run on the account, which has no R2 yet.
const FILE_USAGE_QUERY = `query FileUsage($account: string!, $start: Time!, $end: Time!, $month: Time!) {
  viewer {
    accounts(filter: { accountTag: $account }) {
      storage: r2StorageAdaptiveGroups(limit: ${GROUP_LIMIT}, filter: { datetime_geq: $start, datetime_lt: $end }) {
        max { payloadSize metadataSize }
        dimensions { bucketName }
      }
      operations: r2OperationsAdaptiveGroups(limit: ${GROUP_LIMIT}, filter: { datetime_geq: $month, datetime_lt: $end }) {
        sum { requests }
        dimensions { actionType }
      }
    }
  }
}`;

// The names in the answer to FILE_USAGE_QUERY, including its aliases.
const FieldEnum = {
  ACTION: 'actionType',
  DIMENSIONS: 'dimensions',
  MAX: 'max',
  METADATA_SIZE: 'metadataSize',
  OPERATIONS: 'operations',
  PAYLOAD_SIZE: 'payloadSize',
  REQUESTS: 'requests',
  STORAGE: 'storage',
  SUM: 'sum',
} as const;

const FREE_ACTIONS: readonly string[] = ['AbortMultipartUpload', 'DeleteBucket', 'DeleteObject'];

// Cloudflare's Class B. Every other action that is not free counts as a write, the class with the
// smaller allowance, so that an action Cloudflare adds later is never missed.
const READ_ACTIONS: readonly string[] = [
  'GetBucketCors',
  'GetBucketEncryption',
  'GetBucketLifecycleConfiguration',
  'GetBucketLocation',
  'GetObject',
  'HeadBucket',
  'HeadObject',
  'UsageSummary',
];

const MONTH_LENGTH = 'YYYY-MM'.length;

const FIRST_OF_MONTH = '-01T00:00:00Z';

export interface UsagePeriod {
  account: string;
  end: string;
  start: string;
}

function storedBytes(account: unknown): number {
  return groups(property(account, FieldEnum.STORAGE)).reduce<number>((sum, group) => {
    const largest = property(group, FieldEnum.MAX);

    return (
      sum +
      count(property(largest, FieldEnum.PAYLOAD_SIZE)) +
      count(property(largest, FieldEnum.METADATA_SIZE))
    );
  }, 0);
}

function operations(account: unknown, counts: (action: string) => boolean): number {
  return groups(property(account, FieldEnum.OPERATIONS))
    .filter((group) =>
      counts(String(property(property(group, FieldEnum.DIMENSIONS), FieldEnum.ACTION))),
    )
    .reduce<number>(
      (sum, group) => sum + count(property(property(group, FieldEnum.SUM), FieldEnum.REQUESTS)),
      0,
    );
}

/** Reads how much the account's R2 buckets hold and how many operations they served this month. */
export async function readFileUsage(
  fetcher: Fetcher,
  apiToken: string,
  period: UsagePeriod,
): Promise<UsageReading[]> {
  const account = await queryAccount(fetcher, apiToken, FILE_USAGE_QUERY, {
    ...period,
    month: `${period.start.slice(0, MONTH_LENGTH)}${FIRST_OF_MONTH}`,
  });

  return [
    { measure: UsageMeasureEnum.FILE_STORAGE, subject: null, used: storedBytes(account) },
    {
      measure: UsageMeasureEnum.FILE_WRITES,
      subject: null,
      used: operations(
        account,
        (action) => !FREE_ACTIONS.includes(action) && !READ_ACTIONS.includes(action),
      ),
    },
    {
      measure: UsageMeasureEnum.FILE_READS,
      subject: null,
      used: operations(account, (action) => READ_ACTIONS.includes(action)),
    },
  ];
}
