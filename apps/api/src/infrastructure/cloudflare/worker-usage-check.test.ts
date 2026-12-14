import { describe, expect, it, vi } from 'vitest';

import { createWorkerUsageCheck } from './worker-api.ts';
import { readWorkerConfiguration } from './worker-configuration.ts';
import type { WorkerConfiguration } from './worker-configuration.ts';

const DATABASE = { batch: () => Promise.resolve([]), prepare: () => null };

const SETTINGS = {
  APP_ORIGIN: 'https://rent.example',
  DB: DATABASE,
  EMAIL_DELIVERY: 'cloudflare',
  EMAIL_FROM: 'noreply@rent.example',
  IDENTIFIER_KEY: 'a-test-identifier-key-of-32-chars',
  PASSWORD_ITERATIONS: '100000',
  RENT_HUB_ENV: 'prod',
};

const USAGE = {
  USAGE_ACCOUNT_ID: '0123456789abcdef0123456789abcdef',
  USAGE_ALERT_TO: 'owner@example.test',
  USAGE_API_TOKEN: 'analytics-read-token',
};

function configured(
  settings: Record<string, unknown>,
  send = vi.fn(() => Promise.resolve({})),
): WorkerConfiguration {
  const result = readWorkerConfiguration({ ...settings, EMAIL: { send } });

  if (!result.ok) throw new Error(result.invalid.join());

  return result.configuration;
}

// Yesterday's Worker requests at 95% of the daily allowance.
const BUSY_ANSWER = {
  data: {
    viewer: {
      accounts: [{ rows: [], sizes: [], workers: [{ sum: { requests: 95_000 } }] }],
    },
  },
};

const ORDINARY_DAY = { now: () => new Date('2026-12-20T03:00:05Z') };

const REMINDER_DAY = { now: () => new Date('2027-03-07T03:00:05Z') };

describe('the Worker usage check', () => {
  it('is off without its settings', () => {
    expect(createWorkerUsageCheck(configured(SETTINGS))).toBeNull();
  });

  it('emails the owner through the Worker email delivery', async () => {
    const send = vi.fn(() => Promise.resolve({}));
    const fetcher = vi.fn(() => Promise.resolve(Response.json(BUSY_ANSWER)));

    const check = createWorkerUsageCheck(
      configured({ ...SETTINGS, ...USAGE }, send),
      fetcher,
      ORDINARY_DAY,
    );

    await check?.();

    expect(fetcher).toHaveBeenCalledOnce();
    expect(send).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        subject: 'Rent Hub: utilização perto do limite gratuito',
        to: USAGE.USAGE_ALERT_TO,
      }),
    );
  });

  it('still reads the usage when the reminder about the trial cannot be sent', async () => {
    const send = vi.fn(() => Promise.reject(new Error('email down')));
    const fetcher = vi.fn(() => Promise.resolve(Response.json(BUSY_ANSWER)));

    const check = createWorkerUsageCheck(
      configured({ ...SETTINGS, ...USAGE }, send),
      fetcher,
      REMINDER_DAY,
    );

    await expect(check?.()).rejects.toThrow('The email could not be sent');

    expect(fetcher).toHaveBeenCalledOnce();
    expect(send).toHaveBeenCalledTimes(2);
  });
});
