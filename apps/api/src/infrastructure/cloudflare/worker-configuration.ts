import { isEmailAddress } from '@rent-hub/contracts';

import { FREE_FILE_STORAGE_BYTES } from '../../domain/index.ts';
import { isObject } from '../../index.ts';
import type { D1DatabaseLike } from '../sql/index.ts';

import type { GoogleServiceAccount } from './google-identity.ts';
import type { SendEmailBinding } from './cloudflare-email-sender.ts';
import type { R2BucketLike } from './r2-file-storage.ts';

/** The names of the Worker's bindings, variables and secrets, as `wrangler.json` and the secret store give them. */
export const WorkerSettingEnum = {
  APP_ORIGIN: 'APP_ORIGIN',
  DB: 'DB',
  EMAIL: 'EMAIL',
  EMAIL_DELIVERY: 'EMAIL_DELIVERY',
  EMAIL_FROM: 'EMAIL_FROM',
  FILES: 'FILES',
  FILES_LIMIT_BYTES: 'FILES_LIMIT_BYTES',
  IDENTIFIER_KEY: 'IDENTIFIER_KEY',
  PASSWORD_ITERATIONS: 'PASSWORD_ITERATIONS',
  RENT_HUB_ENV: 'RENT_HUB_ENV',
  SCANNER_KEY: 'SCANNER_KEY',
  SCANNER_URL: 'SCANNER_URL',
  USAGE_ACCOUNT_ID: 'USAGE_ACCOUNT_ID',
  USAGE_ALERT_TO: 'USAGE_ALERT_TO',
  USAGE_API_TOKEN: 'USAGE_API_TOKEN',
} as const;

export type WorkerSetting = (typeof WorkerSettingEnum)[keyof typeof WorkerSettingEnum];

/** The deployed environments a Worker can belong to. */
export const WorkerEnvironmentEnum = {
  PROD: 'prod',
  TEST: 'test',
} as const;

export type WorkerEnvironmentName =
  (typeof WorkerEnvironmentEnum)[keyof typeof WorkerEnvironmentEnum];

/** How the Worker delivers emails: through Cloudflare Email Service, or recorded in D1 without sending (TEST only). */
export const EmailDeliveryEnum = {
  CLOUDFLARE: 'cloudflare',
  OUTBOX: 'outbox',
} as const;

export type EmailDelivery = (typeof EmailDeliveryEnum)[keyof typeof EmailDeliveryEnum];

// Shorter keys are easier to guess; 32 characters is the base64 text of 24 random bytes.
export const MINIMUM_IDENTIFIER_KEY_LENGTH = 32;

const DECIMAL_PATTERN = /^[1-9]\d*$/;

// A Cloudflare account identifier: 32 lowercase hexadecimal characters.
const ACCOUNT_ID_PATTERN = /^[0-9a-f]{32}$/;

// Deployed Workers refuse PBKDF2 above this many iterations (local workerd does not), so a higher
// setting would fail every sign-up and sign-in. Measured on TEST on 2026-12-11.
export const WORKER_MAXIMUM_PBKDF2_ITERATIONS = 100_000;

const SECURE_PREFIX = 'https://';

const PRIVATE_KEY_PREFIX = '-----BEGIN PRIVATE KEY-----';

const ENVIRONMENT_NAMES: readonly string[] = Object.values(WorkerEnvironmentEnum);

const EMAIL_DELIVERIES: readonly string[] = Object.values(EmailDeliveryEnum);

// Emails may be recorded instead of delivered only here.
const OUTBOX_ENVIRONMENTS: readonly string[] = [WorkerEnvironmentEnum.TEST];

/** Where the Worker's emails go, with what that delivery needs. */
export type WorkerEmail =
  | { delivery: typeof EmailDeliveryEnum.OUTBOX }
  | {
      binding: SendEmailBinding;
      delivery: typeof EmailDeliveryEnum.CLOUDFLARE;
      senderAddress: string;
    };

/** Where uploaded files are kept and the most they may take together, where a bucket is bound. */
export type WorkerFiles =
  { enabled: false } | { bucket: R2BucketLike; enabled: true; limitBytes: number };

/** The malware scanner service, on where `SCANNER_URL` is set. Without it no file is accepted. */
export type WorkerScanner =
  { enabled: false } | { account: GoogleServiceAccount; enabled: true; origin: string };

/** The daily check of the account's free allowances, on where `USAGE_ACCOUNT_ID` is set. */
export type WorkerUsage =
  { enabled: false } | { accountId: string; apiToken: string; enabled: true; recipient: string };

export interface WorkerConfiguration {
  appOrigin: string;
  database: D1DatabaseLike;
  email: WorkerEmail;
  environment: WorkerEnvironmentName;
  files: WorkerFiles;
  identifierKey: string;
  passwordIterations: number;
  scanner: WorkerScanner;
  usage: WorkerUsage;
}

/** The configuration, or the names of the settings that are missing or invalid; never their values. */
export type WorkerConfigurationResult =
  { configuration: WorkerConfiguration; ok: true } | { invalid: WorkerSetting[]; ok: false };

type Settings = Readonly<Record<string, unknown>>;

type Required = <T>(name: WorkerSetting, value: T | null) => T | null;

function text(settings: Settings, name: WorkerSetting): string | null {
  const value = settings[name];

  return typeof value === 'string' && value.length > 0 ? value : null;
}

function isD1Database(value: unknown): value is D1DatabaseLike {
  return (
    typeof value === 'object' &&
    value !== null &&
    'prepare' in value &&
    typeof value.prepare === 'function' &&
    'batch' in value &&
    typeof value.batch === 'function'
  );
}

function isEnvironmentName(value: string): value is WorkerEnvironmentName {
  return ENVIRONMENT_NAMES.includes(value);
}

function isEmailDelivery(value: string): value is EmailDelivery {
  return EMAIL_DELIVERIES.includes(value);
}

function environmentOf(settings: Settings): WorkerEnvironmentName | null {
  const value = text(settings, WorkerSettingEnum.RENT_HUB_ENV);

  return value !== null && isEnvironmentName(value) ? value : null;
}

function originOf(settings: Settings): string | null {
  const value = text(settings, WorkerSettingEnum.APP_ORIGIN);

  if (value === null || !URL.canParse(value)) return null;

  return new URL(value).origin === value ? value : null;
}

function databaseOf(settings: Settings): D1DatabaseLike | null {
  const value = settings[WorkerSettingEnum.DB];

  return isD1Database(value) ? value : null;
}

function emailDeliveryOf(
  settings: Settings,
  environment: WorkerEnvironmentName | null,
): EmailDelivery | null {
  const value = text(settings, WorkerSettingEnum.EMAIL_DELIVERY);

  if (value === null || !isEmailDelivery(value)) return null;

  if (value !== EmailDeliveryEnum.OUTBOX) return value;

  return environment !== null && OUTBOX_ENVIRONMENTS.includes(environment) ? value : null;
}

function isSendEmailBinding(value: unknown): value is SendEmailBinding {
  return (
    typeof value === 'object' &&
    value !== null &&
    'send' in value &&
    typeof value.send === 'function'
  );
}

function emailBindingOf(settings: Settings): SendEmailBinding | null {
  const value = settings[WorkerSettingEnum.EMAIL];

  return isSendEmailBinding(value) ? value : null;
}

function senderAddressOf(settings: Settings): string | null {
  const value = text(settings, WorkerSettingEnum.EMAIL_FROM);

  return value !== null && isEmailAddress(value) ? value : null;
}

// Cloudflare delivery also needs its binding and the sender address of an onboarded domain.
function emailOf(
  settings: Settings,
  environment: WorkerEnvironmentName | null,
  required: Required,
): WorkerEmail | null {
  const delivery = required(
    WorkerSettingEnum.EMAIL_DELIVERY,
    emailDeliveryOf(settings, environment),
  );

  if (delivery !== EmailDeliveryEnum.CLOUDFLARE) {
    return delivery === null ? null : { delivery };
  }

  const binding = required(WorkerSettingEnum.EMAIL, emailBindingOf(settings));

  const senderAddress = required(WorkerSettingEnum.EMAIL_FROM, senderAddressOf(settings));

  return binding === null || senderAddress === null ? null : { binding, delivery, senderAddress };
}

function identifierKeyOf(settings: Settings): string | null {
  const value = text(settings, WorkerSettingEnum.IDENTIFIER_KEY);

  return value !== null && value.length >= MINIMUM_IDENTIFIER_KEY_LENGTH ? value : null;
}

function passwordIterationsOf(settings: Settings): number | null {
  const value = text(settings, WorkerSettingEnum.PASSWORD_ITERATIONS);

  if (value === null || !DECIMAL_PATTERN.test(value)) return null;

  const iterations = Number(value);

  return iterations <= WORKER_MAXIMUM_PBKDF2_ITERATIONS ? iterations : null;
}

function isR2Bucket(value: unknown): value is R2BucketLike {
  return (
    typeof value === 'object' &&
    value !== null &&
    'delete' in value &&
    typeof value.delete === 'function' &&
    'get' in value &&
    typeof value.get === 'function' &&
    'put' in value &&
    typeof value.put === 'function'
  );
}

function bucketOf(settings: Settings): R2BucketLike | null {
  const value = settings[WorkerSettingEnum.FILES];

  return isR2Bucket(value) ? value : null;
}

function filesLimitOf(settings: Settings): number | null {
  const value = text(settings, WorkerSettingEnum.FILES_LIMIT_BYTES);

  if (value === null || !DECIMAL_PATTERN.test(value)) return null;

  const limit = Number(value);

  return limit <= FREE_FILE_STORAGE_BYTES ? limit : null;
}

// R2 bills what goes above its allowance and has no spending cap, so a bucket is refused without a
// limit of its own. Null when one of the two is missing or invalid.
function filesOf(settings: Settings, required: Required): WorkerFiles | null {
  if (
    settings[WorkerSettingEnum.FILES] === undefined &&
    settings[WorkerSettingEnum.FILES_LIMIT_BYTES] === undefined
  ) {
    return { enabled: false };
  }

  const bucket = required(WorkerSettingEnum.FILES, bucketOf(settings));

  const limitBytes = required(WorkerSettingEnum.FILES_LIMIT_BYTES, filesLimitOf(settings));

  return bucket === null || limitBytes === null ? null : { bucket, enabled: true, limitBytes };
}

function scannerOriginOf(settings: Settings): string | null {
  const value = text(settings, WorkerSettingEnum.SCANNER_URL);

  if (value === null || !value.startsWith(SECURE_PREFIX) || !URL.canParse(value)) return null;

  return new URL(value).origin === value ? value : null;
}

function parseJson(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

// The whole key file that Google gives for a service account, of which only two values are used.
function scannerAccountOf(settings: Settings): GoogleServiceAccount | null {
  const key = parseJson(text(settings, WorkerSettingEnum.SCANNER_KEY) ?? '');

  if (!isObject(key)) return null;

  const { client_email: email, private_key: privateKey } = key;

  return typeof email === 'string' &&
    isEmailAddress(email) &&
    typeof privateKey === 'string' &&
    privateKey.startsWith(PRIVATE_KEY_PREFIX)
    ? { email, privateKey }
    : null;
}

// The committed address turns the scanner on, so its secret can be stored first without effect. A
// scanner lets uploads in, so it also needs the place where they are kept.
function scannerOf(
  settings: Settings,
  files: WorkerFiles | null,
  required: Required,
): WorkerScanner | null {
  if (settings[WorkerSettingEnum.SCANNER_URL] === undefined) return { enabled: false };

  const origin = required(WorkerSettingEnum.SCANNER_URL, scannerOriginOf(settings));

  const account = required(WorkerSettingEnum.SCANNER_KEY, scannerAccountOf(settings));

  if (files?.enabled === false) required(WorkerSettingEnum.FILES, null);

  return origin === null || account === null || files?.enabled !== true
    ? null
    : { account, enabled: true, origin };
}

function matching(
  settings: Settings,
  name: WorkerSetting,
  accepts: (value: string) => boolean,
): string | null {
  const value = text(settings, name);

  return value !== null && accepts(value) ? value : null;
}

// The committed account variable turns the check on, so its secrets can be stored first without
// effect. Null when it is on and a setting is missing or invalid.
function usageOf(settings: Settings, required: Required): WorkerUsage | null {
  if (text(settings, WorkerSettingEnum.USAGE_ACCOUNT_ID) === null) {
    return { enabled: false };
  }

  const accountId = required(
    WorkerSettingEnum.USAGE_ACCOUNT_ID,
    matching(settings, WorkerSettingEnum.USAGE_ACCOUNT_ID, (value) =>
      ACCOUNT_ID_PATTERN.test(value),
    ),
  );

  const recipient = required(
    WorkerSettingEnum.USAGE_ALERT_TO,
    matching(settings, WorkerSettingEnum.USAGE_ALERT_TO, isEmailAddress),
  );

  const apiToken = required(
    WorkerSettingEnum.USAGE_API_TOKEN,
    text(settings, WorkerSettingEnum.USAGE_API_TOKEN),
  );

  return accountId === null || recipient === null || apiToken === null
    ? null
    : { accountId, apiToken, enabled: true, recipient };
}

/** Reads and checks the Worker's settings. A missing or invalid one is reported by name, and no default replaces it. */
export function readWorkerConfiguration(settings: Settings): WorkerConfigurationResult {
  const invalid: WorkerSetting[] = [];

  const required: Required = (name, value) => {
    if (value === null) invalid.push(name);

    return value;
  };

  const environment = required(WorkerSettingEnum.RENT_HUB_ENV, environmentOf(settings));

  const appOrigin = required(WorkerSettingEnum.APP_ORIGIN, originOf(settings));

  const database = required(WorkerSettingEnum.DB, databaseOf(settings));

  const email = emailOf(settings, environment, required);

  const identifierKey = required(WorkerSettingEnum.IDENTIFIER_KEY, identifierKeyOf(settings));

  const passwordIterations = required(
    WorkerSettingEnum.PASSWORD_ITERATIONS,
    passwordIterationsOf(settings),
  );

  const files = filesOf(settings, required);

  const scanner = scannerOf(settings, files, required);

  const usage = usageOf(settings, required);

  if (
    files === null ||
    scanner === null ||
    usage === null ||
    environment === null ||
    appOrigin === null ||
    database === null ||
    email === null ||
    identifierKey === null ||
    passwordIterations === null
  ) {
    return { invalid, ok: false };
  }

  return {
    configuration: {
      appOrigin,
      database,
      email,
      environment,
      files,
      identifierKey,
      passwordIterations,
      scanner,
      usage,
    },
    ok: true,
  };
}
