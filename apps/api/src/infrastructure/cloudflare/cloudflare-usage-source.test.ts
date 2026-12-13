import { describe, expect, it, vi } from 'vitest';

import { UsageMeasureEnum } from '../../domain/index.ts';

import { createCloudflareUsageSource } from './cloudflare-usage-source.ts';
import type { Fetcher } from './cloudflare-analytics.ts';

const ACCOUNT = '0123456789abcdef0123456789abcdef';

const TOKEN = 'analytics-read-token';

const WITHOUT_FILES = { accountId: ACCOUNT, apiToken: TOKEN, files: false };

// The shape Cloudflare answered for the account on 2026-12-11.
const ANSWER = {
  data: {
    viewer: {
      accounts: [
        {
          rows: [{ sum: { rowsRead: 8_419, rowsWritten: 1_086 } }],
          sizes: [
            {
              dimensions: { databaseId: 'prod-db' },
              max: { databaseSizeBytes: 585_728 },
            },
            {
              dimensions: { databaseId: 'test-db' },
              max: { databaseSizeBytes: 585_728 },
            },
          ],
          workers: [{ sum: { requests: 271 } }],
        },
      ],
    },
  },
  errors: null,
};

// The shape of Cloudflare's R2 metrics page.
const FILES_ANSWER = {
  data: {
    viewer: {
      accounts: [
        {
          operations: [
            { dimensions: { actionType: 'PutObject' }, sum: { requests: 40 } },
            { dimensions: { actionType: 'GetObject' }, sum: { requests: 300 } },
            { dimensions: { actionType: 'HeadObject' }, sum: { requests: 5 } },
            { dimensions: { actionType: 'DeleteObject' }, sum: { requests: 900 } },
            { dimensions: { actionType: 'AnActionAddedLater' }, sum: { requests: 2 } },
          ],
          storage: [
            {
              dimensions: { bucketName: 'eu_rent-hub-files-prod' },
              max: { metadataSize: 1_000, payloadSize: 7_000_000_000 },
            },
            {
              dimensions: { bucketName: 'eu_rent-hub-files-test' },
              max: { metadataSize: 500, payloadSize: 200_000_000 },
            },
          ],
        },
      ],
    },
  },
  errors: null,
};

function answering(body: unknown, status = 200) {
  return vi.fn<Fetcher>(() => Promise.resolve(Response.json(body, { status })));
}

describe('the Cloudflare usage source', () => {
  it('asks the analytics API for one UTC day of the account with the token', async () => {
    const fetcher = answering(ANSWER);

    await createCloudflareUsageSource(WITHOUT_FILES, fetcher).readDay('2026-12-31');

    const [url, init] = fetcher.mock.calls[0] ?? [];
    const body: unknown = JSON.parse(String(init?.body));

    expect(url).toBe('https://api.cloudflare.com/client/v4/graphql');
    expect(init?.method).toBe('POST');
    expect(new Headers(init?.headers).get('authorization')).toBe(`Bearer ${TOKEN}`);
    expect(body).toMatchObject({
      variables: {
        account: ACCOUNT,
        day: '2026-12-31',
        end: '2027-01-01T00:00:00Z',
        start: '2026-12-31T00:00:00Z',
      },
    });
  });

  it('turns the answer into readings, one size per database', async () => {
    const source = createCloudflareUsageSource(WITHOUT_FILES, answering(ANSWER));

    await expect(source.readDay('2026-12-11')).resolves.toEqual([
      { measure: UsageMeasureEnum.WORKER_REQUESTS, subject: null, used: 271 },
      { measure: UsageMeasureEnum.D1_ROWS_READ, subject: null, used: 8_419 },
      { measure: UsageMeasureEnum.D1_ROWS_WRITTEN, subject: null, used: 1_086 },
      {
        measure: UsageMeasureEnum.D1_DATABASE_SIZE,
        subject: 'prod-db',
        used: 585_728,
      },
      {
        measure: UsageMeasureEnum.D1_DATABASE_SIZE,
        subject: 'test-db',
        used: 585_728,
      },
    ]);
  });

  it('asks for files only where they are kept, counting operations from the first of the month', async () => {
    const fetcher = vi
      .fn<Fetcher>()
      .mockResolvedValueOnce(Response.json(ANSWER))
      .mockResolvedValueOnce(Response.json(FILES_ANSWER));

    const readings = await createCloudflareUsageSource(
      { ...WITHOUT_FILES, files: true },
      fetcher,
    ).readDay('2026-12-11');

    const body: unknown = JSON.parse(String(fetcher.mock.calls[1]?.[1].body));

    expect(body).toMatchObject({
      variables: {
        account: ACCOUNT,
        end: '2026-12-12T00:00:00Z',
        month: '2026-12-01T00:00:00Z',
        start: '2026-12-11T00:00:00Z',
      },
    });

    // Deletions are free, and an unknown action counts in the class with the smaller allowance.
    expect(readings.slice(-3)).toEqual([
      { measure: UsageMeasureEnum.FILE_STORAGE, subject: null, used: 7_200_001_500 },
      { measure: UsageMeasureEnum.FILE_WRITES, subject: null, used: 42 },
      { measure: UsageMeasureEnum.FILE_READS, subject: null, used: 305 },
    ]);
  });

  it('counts a day without database activity as zero', async () => {
    const quiet = {
      data: { viewer: { accounts: [{ rows: [], sizes: [], workers: [] }] } },
    };

    const readings = await createCloudflareUsageSource(WITHOUT_FILES, answering(quiet)).readDay(
      '2026-12-10',
    );

    expect(readings.map((reading) => reading.used)).toEqual([0, 0, 0]);
  });

  it.each([
    ['a refused token', { success: false }, 400],
    ['a GraphQL error', { data: null, errors: [{ message: 'budget' }] }, 200],
    ['an account the token cannot see', { data: { viewer: { accounts: [] } } }, 200],
  ])('fails safely on %s', async (_case, body, status) => {
    const source = createCloudflareUsageSource(WITHOUT_FILES, answering(body, status));

    const failure: unknown = await source.readDay('2026-12-10').catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(Error);
    expect(failure).toMatchObject({
      message: 'The Cloudflare usage could not be read',
      name: 'UsageReadError',
    });
  });
});
