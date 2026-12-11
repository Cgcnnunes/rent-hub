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
        identifierKey: VALID.IDENTIFIER_KEY,
        passwordIterations: 100_000,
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
    expect(
      invalidNames({ ...VALID, ...CLOUDFLARE_EMAIL, [name]: value }),
    ).toEqual([name]);
  });

  it('never records emails in PROD', () => {
    expect(invalidNames({ ...VALID, RENT_HUB_ENV: 'prod' })).toEqual([
      'EMAIL_DELIVERY',
    ]);
  });
});
