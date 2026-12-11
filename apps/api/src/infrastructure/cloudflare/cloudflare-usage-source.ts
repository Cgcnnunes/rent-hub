import {
  HttpHeaderEnum,
  HttpMethodEnum,
  MediaTypeEnum,
} from '@rent-hub/contracts';

import type { UsageSource } from '../../application/usage/index.ts';
import { UsageMeasureEnum } from '../../domain/index.ts';
import type { UsageReading } from '../../domain/index.ts';
import { isObject } from '../../index.ts';

/** Sends one HTTP request; the Worker's global `fetch` in production. */
export type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

const GRAPHQL_URL = 'https://api.cloudflare.com/client/v4/graphql';

// Every group of a day fits well below this; Cloudflare caps each node's records.
const GROUP_LIMIT = 10_000;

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

const BEARER_PREFIX = 'Bearer ';

// The names in the answer to USAGE_QUERY, including its aliases.
const FieldEnum = {
  ACCOUNTS: 'accounts',
  DATA: 'data',
  DATABASE_ID: 'databaseId',
  DATABASE_SIZE: 'databaseSizeBytes',
  DIMENSIONS: 'dimensions',
  ERRORS: 'errors',
  MAX: 'max',
  REQUESTS: 'requests',
  ROWS: 'rows',
  ROWS_READ: 'rowsRead',
  ROWS_WRITTEN: 'rowsWritten',
  SIZES: 'sizes',
  SUM: 'sum',
  VIEWER: 'viewer',
  WORKERS: 'workers',
} as const;

const USAGE_READ_ERROR = 'UsageReadError';

const USAGE_READ_MESSAGE = 'The Cloudflare usage could not be read';

function failure(): Error {
  const error = new Error(USAGE_READ_MESSAGE);

  error.name = USAGE_READ_ERROR;

  return error;
}

function property(value: unknown, key: string): unknown {
  return isObject(value) ? value[key] : undefined;
}

function groups(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function count(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

// Sums one field of a node's groups; a day without activity has no group.
function total(node: unknown, field: string): number {
  return groups(node).reduce<number>(
    (sum, group) =>
      sum + count(property(property(group, FieldEnum.SUM), field)),
    0,
  );
}

function nextDay(day: string): string {
  const date = new Date(`${day}${START_OF_DAY}`);

  date.setUTCDate(date.getUTCDate() + 1);

  return date.toISOString().slice(0, day.length);
}

// The one account of the answer, or a failure for an error or an unexpected shape.
function accountOf(body: unknown): unknown {
  const errors = property(body, FieldEnum.ERRORS);

  if (Array.isArray(errors) && errors.length) throw failure();

  const [account] = groups(
    property(
      property(property(body, FieldEnum.DATA), FieldEnum.VIEWER),
      FieldEnum.ACCOUNTS,
    ),
  );

  if (!isObject(account)) throw failure();

  return account;
}

function readingsOf(account: unknown): UsageReading[] {
  const sizes = groups(property(account, FieldEnum.SIZES)).map((group) => {
    const subject = property(
      property(group, FieldEnum.DIMENSIONS),
      FieldEnum.DATABASE_ID,
    );

    return {
      measure: UsageMeasureEnum.D1_DATABASE_SIZE,
      subject: typeof subject === 'string' ? subject : null,
      used: count(
        property(property(group, FieldEnum.MAX), FieldEnum.DATABASE_SIZE),
      ),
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

/**
 * Reads the account's usage from Cloudflare's GraphQL Analytics API. These figures are Cloudflare's
 * analytics, not its billing records, so they are close to the counted usage but not identical.
 */
export function createCloudflareUsageSource(
  accountId: string,
  apiToken: string,
  fetcher: Fetcher,
): UsageSource {
  return {
    async readDay(day) {
      const response = await fetcher(GRAPHQL_URL, {
        body: JSON.stringify({
          query: USAGE_QUERY,
          variables: {
            account: accountId,
            day,
            end: `${nextDay(day)}${START_OF_DAY}`,
            start: `${day}${START_OF_DAY}`,
          },
        }),
        headers: {
          [HttpHeaderEnum.AUTHORIZATION]: `${BEARER_PREFIX}${apiToken}`,
          [HttpHeaderEnum.CONTENT_TYPE]: MediaTypeEnum.JSON,
        },
        method: HttpMethodEnum.POST,
      });

      if (!response.ok) throw failure();

      return readingsOf(accountOf(await response.json()));
    },
  };
}
