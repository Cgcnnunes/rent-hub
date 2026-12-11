import type { D1DatabaseLike } from '../sql/index.ts';

/** The names of the Worker's bindings, variables and secrets, as `wrangler.json` and the secret store give them. */
export const WorkerSettingEnum = {
  APP_ORIGIN: 'APP_ORIGIN',
  DB: 'DB',
  EMAIL_DELIVERY: 'EMAIL_DELIVERY',
  IDENTIFIER_KEY: 'IDENTIFIER_KEY',
  PASSWORD_ITERATIONS: 'PASSWORD_ITERATIONS',
  RENT_HUB_ENV: 'RENT_HUB_ENV',
} as const;

export type WorkerSetting =
  (typeof WorkerSettingEnum)[keyof typeof WorkerSettingEnum];

/** The deployed environments a Worker can belong to. */
export const WorkerEnvironmentEnum = {
  PROD: 'prod',
  TEST: 'test',
} as const;

export type WorkerEnvironmentName =
  (typeof WorkerEnvironmentEnum)[keyof typeof WorkerEnvironmentEnum];

/** How the Worker delivers emails. Only `outbox`, which records them in D1 without sending, exists until a provider is chosen. */
export const EmailDeliveryEnum = {
  OUTBOX: 'outbox',
} as const;

export type EmailDelivery =
  (typeof EmailDeliveryEnum)[keyof typeof EmailDeliveryEnum];

// Shorter keys are easier to guess; 32 characters is the base64 text of 24 random bytes.
export const MINIMUM_IDENTIFIER_KEY_LENGTH = 32;

const DECIMAL_PATTERN = /^[1-9]\d*$/;

// Deployed Workers refuse PBKDF2 above this many iterations (local workerd does not), so a higher
// setting would fail every sign-up and sign-in. Measured on TEST on 2026-12-11.
export const WORKER_MAXIMUM_PBKDF2_ITERATIONS = 100_000;

const ENVIRONMENT_NAMES: readonly string[] = Object.values(
  WorkerEnvironmentEnum,
);

const EMAIL_DELIVERIES: readonly string[] = Object.values(EmailDeliveryEnum);

// Emails may be recorded instead of delivered only here.
const OUTBOX_ENVIRONMENTS: readonly string[] = [WorkerEnvironmentEnum.TEST];

export interface WorkerConfiguration {
  appOrigin: string;
  database: D1DatabaseLike;
  emailDelivery: EmailDelivery;
  environment: WorkerEnvironmentName;
  identifierKey: string;
  passwordIterations: number;
}

/** The configuration, or the names of the settings that are missing or invalid; never their values. */
export type WorkerConfigurationResult =
  | { configuration: WorkerConfiguration; ok: true }
  | { invalid: WorkerSetting[]; ok: false };

type Settings = Readonly<Record<string, unknown>>;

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

  return environment !== null && OUTBOX_ENVIRONMENTS.includes(environment)
    ? value
    : null;
}

function identifierKeyOf(settings: Settings): string | null {
  const value = text(settings, WorkerSettingEnum.IDENTIFIER_KEY);

  return value !== null && value.length >= MINIMUM_IDENTIFIER_KEY_LENGTH
    ? value
    : null;
}

function passwordIterationsOf(settings: Settings): number | null {
  const value = text(settings, WorkerSettingEnum.PASSWORD_ITERATIONS);

  if (value === null || !DECIMAL_PATTERN.test(value)) return null;

  const iterations = Number(value);

  return iterations <= WORKER_MAXIMUM_PBKDF2_ITERATIONS ? iterations : null;
}

/** Reads and checks the Worker's settings. A missing or invalid one is reported by name, and no default replaces it. */
export function readWorkerConfiguration(
  settings: Settings,
): WorkerConfigurationResult {
  const invalid: WorkerSetting[] = [];

  function required<T>(name: WorkerSetting, value: T | null): T | null {
    if (value === null) invalid.push(name);

    return value;
  }

  const environment = required(
    WorkerSettingEnum.RENT_HUB_ENV,
    environmentOf(settings),
  );

  const appOrigin = required(WorkerSettingEnum.APP_ORIGIN, originOf(settings));

  const database = required(WorkerSettingEnum.DB, databaseOf(settings));

  const emailDelivery = required(
    WorkerSettingEnum.EMAIL_DELIVERY,
    emailDeliveryOf(settings, environment),
  );

  const identifierKey = required(
    WorkerSettingEnum.IDENTIFIER_KEY,
    identifierKeyOf(settings),
  );

  const passwordIterations = required(
    WorkerSettingEnum.PASSWORD_ITERATIONS,
    passwordIterationsOf(settings),
  );

  if (
    environment === null ||
    appOrigin === null ||
    database === null ||
    emailDelivery === null ||
    identifierKey === null ||
    passwordIterations === null
  ) {
    return { invalid, ok: false };
  }

  return {
    configuration: {
      appOrigin,
      database,
      emailDelivery,
      environment,
      identifierKey,
      passwordIterations,
    },
    ok: true,
  };
}
