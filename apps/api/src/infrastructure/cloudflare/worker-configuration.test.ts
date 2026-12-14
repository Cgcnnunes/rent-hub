import { describe, expect, it } from 'vitest';

import { readWorkerConfiguration } from './worker-configuration.ts';

const DATABASE = { batch: () => Promise.resolve([]), prepare: () => null };

const EMAIL_BINDING = { send: () => Promise.resolve({}) };

const CLOUDFLARE_EMAIL = {
  EMAIL: EMAIL_BINDING,
  EMAIL_DELIVERY: 'cloudflare',
  EMAIL_FROM: 'noreply@rent-hub.example',
};

const VALID = {
  APP_ORIGIN: 'https://rent-hub-web-test.example',
  DB: DATABASE,
  EMAIL_DELIVERY: 'outbox',
  IDENTIFIER_KEY: 'a-test-identifier-key-of-32-chars',
  PASSWORD_ITERATIONS: '100000',
  RENT_HUB_ENV: 'test',
};

const USAGE = {
  USAGE_ACCOUNT_ID: '0123456789abcdef0123456789abcdef',
  USAGE_ALERT_TO: 'owner@example.test',
  USAGE_API_TOKEN: 'analytics-read-token',
};

const BUCKET = {
  delete: () => Promise.resolve(),
  get: () => Promise.resolve(null),
  put: () => Promise.resolve(null),
};

const SCANNER_ACCOUNT = {
  client_email: 'scanner-caller@rent-hub.example',
  private_key: '-----BEGIN PRIVATE KEY-----\nsynthetic\n-----END PRIVATE KEY-----\n',
};

const SCANNER = {
  SCANNER_KEY: JSON.stringify(SCANNER_ACCOUNT),
  SCANNER_URL: 'https://scanner.example.test',
};

const FILES = { FILES: BUCKET, FILES_LIMIT_BYTES: '8000000000' };

function invalidNames(settings: Record<string, unknown>): string[] {
  const result = readWorkerConfiguration(settings);

  return result.ok ? [] : result.invalid;
}

describe('the Worker configuration', () => {
  it('reads a complete TEST configuration', () => {
    expect(readWorkerConfiguration(VALID)).toEqual({
      configuration: {
        appOrigin: VALID.APP_ORIGIN,
        database: DATABASE,
        email: { delivery: 'outbox' },
        environment: 'test',
        files: { enabled: false },
        identifierKey: VALID.IDENTIFIER_KEY,
        passwordIterations: 100_000,
        scanner: { enabled: false },
        usage: { enabled: false },
      },
      ok: true,
    });
  });

  it('names every missing setting and no value', () => {
    const result = readWorkerConfiguration({});

    expect(result).toEqual({
      invalid: [
        'RENT_HUB_ENV',
        'APP_ORIGIN',
        'DB',
        'EMAIL_DELIVERY',
        'IDENTIFIER_KEY',
        'PASSWORD_ITERATIONS',
      ],
      ok: false,
    });
  });

  it.each([
    ['APP_ORIGIN', 'https://rent-hub.example/app'],
    ['APP_ORIGIN', 'not a url'],
    ['DB', 'rent-hub-test'],
    ['EMAIL_DELIVERY', 'smtp'],
    ['IDENTIFIER_KEY', 'too-short'],
    ['PASSWORD_ITERATIONS', '0'],
    ['PASSWORD_ITERATIONS', '100,000'],
    ['PASSWORD_ITERATIONS', '100001'],
    ['PASSWORD_ITERATIONS', '600000'],
  ])('refuses %s set to %j', (name, value) => {
    expect(invalidNames({ ...VALID, [name]: value })).toEqual([name]);
  });

  it('refuses an unknown environment, and emails recorded in it', () => {
    expect(invalidNames({ ...VALID, RENT_HUB_ENV: 'local' })).toEqual([
      'RENT_HUB_ENV',
      'EMAIL_DELIVERY',
    ]);
  });

  it('sends through Cloudflare in any environment', () => {
    const result = readWorkerConfiguration({
      ...VALID,
      ...CLOUDFLARE_EMAIL,
      RENT_HUB_ENV: 'prod',
    });

    expect(result.ok && result.configuration.email).toEqual({
      binding: EMAIL_BINDING,
      delivery: 'cloudflare',
      senderAddress: CLOUDFLARE_EMAIL.EMAIL_FROM,
    });
  });

  it.each([
    ['EMAIL', undefined],
    ['EMAIL', 'not a binding'],
    ['EMAIL_FROM', undefined],
    ['EMAIL_FROM', 'Rent Hub <noreply@rent-hub.example>'],
  ])('needs a valid %s to send through Cloudflare (%j)', (name, value) => {
    expect(invalidNames({ ...VALID, ...CLOUDFLARE_EMAIL, [name]: value })).toEqual([name]);
  });

  it('never records emails in PROD', () => {
    expect(invalidNames({ ...VALID, RENT_HUB_ENV: 'prod' })).toEqual(['EMAIL_DELIVERY']);
  });

  it('keeps files in a bucket that has a limit of its own', () => {
    const result = readWorkerConfiguration({ ...VALID, ...FILES });

    expect(result.ok && result.configuration.files).toEqual({
      bucket: BUCKET,
      enabled: true,
      limitBytes: 8_000_000_000,
    });
  });

  it.each([
    ['FILES', undefined],
    ['FILES', 'rent-hub-files-test'],
    ['FILES_LIMIT_BYTES', undefined],
    ['FILES_LIMIT_BYTES', ''],
    ['FILES_LIMIT_BYTES', '8 GB'],
    // More than R2 stores without a charge.
    ['FILES_LIMIT_BYTES', '10000000001'],
  ])('refuses files with %s set to %j', (name, value) => {
    expect(invalidNames({ ...VALID, ...FILES, [name]: value })).toEqual([name]);
  });

  it('turns the scanner on with its address, and ignores its key alone', () => {
    const keyOnly = readWorkerConfiguration({ ...VALID, SCANNER_KEY: SCANNER.SCANNER_KEY });

    expect(keyOnly.ok && keyOnly.configuration.scanner).toEqual({ enabled: false });

    const result = readWorkerConfiguration({ ...VALID, ...FILES, ...SCANNER });

    expect(result.ok && result.configuration.scanner).toEqual({
      account: {
        email: SCANNER_ACCOUNT.client_email,
        privateKey: SCANNER_ACCOUNT.private_key,
      },
      enabled: true,
      origin: SCANNER.SCANNER_URL,
    });
  });

  it.each([
    ['SCANNER_URL', ''],
    ['SCANNER_URL', 'http://scanner.example.test'],
    ['SCANNER_URL', 'https://scanner.example.test/scan'],
    ['SCANNER_KEY', undefined],
    ['SCANNER_KEY', 'not json'],
    ['SCANNER_KEY', JSON.stringify({ ...SCANNER_ACCOUNT, client_email: 'nobody' })],
    ['SCANNER_KEY', JSON.stringify({ ...SCANNER_ACCOUNT, private_key: 'secret' })],
  ])('refuses the scanner with %s set to %j', (name, value) => {
    expect(invalidNames({ ...VALID, ...FILES, ...SCANNER, [name]: value })).toEqual([name]);
  });

  it('refuses a scanner without a place to keep the files it lets in', () => {
    expect(invalidNames({ ...VALID, ...SCANNER })).toEqual(['FILES']);
  });

  it('turns the usage check on with its account, and ignores its secrets alone', () => {
    const secretsOnly = readWorkerConfiguration({
      ...VALID,
      USAGE_ALERT_TO: USAGE.USAGE_ALERT_TO,
      USAGE_API_TOKEN: USAGE.USAGE_API_TOKEN,
    });

    expect(secretsOnly.ok && secretsOnly.configuration.usage).toEqual({
      enabled: false,
    });

    const result = readWorkerConfiguration({ ...VALID, ...USAGE });

    expect(result.ok && result.configuration.usage).toEqual({
      accountId: USAGE.USAGE_ACCOUNT_ID,
      apiToken: USAGE.USAGE_API_TOKEN,
      enabled: true,
      recipient: USAGE.USAGE_ALERT_TO,
    });
  });

  it('refuses a partial or invalid usage configuration by name', () => {
    expect(invalidNames({ ...VALID, USAGE_ACCOUNT_ID: USAGE.USAGE_ACCOUNT_ID })).toEqual([
      'USAGE_ALERT_TO',
      'USAGE_API_TOKEN',
    ]);

    expect(
      invalidNames({
        ...VALID,
        ...USAGE,
        USAGE_ACCOUNT_ID: 'not-an-account',
        USAGE_ALERT_TO: 'owner',
      }),
    ).toEqual(['USAGE_ACCOUNT_ID', 'USAGE_ALERT_TO']);
  });
});
