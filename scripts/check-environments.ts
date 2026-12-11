import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

type JsonObject = Record<string, unknown>;

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const CONFIG_FILE = 'wrangler.json';

const CONFIG_FILE_PATTERNS = [
  'wrangler.json',
  '**/wrangler.json',
  'wrangler.jsonc',
  '**/wrangler.jsonc',
  'wrangler.toml',
  '**/wrangler.toml',
];

const ENVIRONMENTS = ['test', 'prod'];

const ENVIRONMENT_VARIABLE = 'RENT_HUB_ENV';

const ENVIRONMENTS_KEY = 'env';

const VARIABLES_KEY = 'vars';

const D1_KEY = 'd1_databases';

const R2_KEY = 'r2_buckets';

const ROUTES_KEY = 'routes';

const SERVICES_KEY = 'services';

const ROUTE_PATTERN_KEY = 'pattern';

const TRIGGERS_KEY = 'triggers';

// Cloudflare Email Service; the sender domain belongs to the account, not to one environment.
const SEND_EMAIL_KEY = 'send_email';

const PROD_ENVIRONMENT = 'prod';

// Secrets belong in the Worker's secret store; a value in vars is committed and readable.
const SECRET_NAMES = ['IDENTIFIER_KEY', 'USAGE_ALERT_TO', 'USAGE_API_TOKEN'];

// Values only TEST may have: PROD must deliver emails, never record them.
const TEST_ONLY_VALUES: Readonly<Record<string, string>> = {
  EMAIL_DELIVERY: 'outbox',
};

const TOP_LEVEL_KEYS = [
  '$schema',
  'assets',
  'compatibility_date',
  'compatibility_flags',
  ENVIRONMENTS_KEY,
  'main',
  'name',
  'observability',
];

const ENVIRONMENT_KEYS = [
  D1_KEY,
  R2_KEY,
  ROUTES_KEY,
  SEND_EMAIL_KEY,
  SERVICES_KEY,
  TRIGGERS_KEY,
  VARIABLES_KEY,
  'workers_dev',
];

const D1_NAME_KEY = 'database_name';

const D1_ENTRY_KEYS = ['binding', 'database_id', D1_NAME_KEY, 'migrations_dir'];

const D1_UNIQUE_KEYS = ['database_id', D1_NAME_KEY];

const R2_NAME_KEY = 'bucket_name';

const R2_ENTRY_KEYS = ['binding', R2_NAME_KEY, 'jurisdiction'];

const R2_UNIQUE_KEYS = [R2_NAME_KEY];

// A service binding names the Worker it calls, which must belong to the same environment.
const SERVICE_NAME_KEY = 'service';

const SERVICE_ENTRY_KEYS = ['binding', SERVICE_NAME_KEY];

const SERVICE_UNIQUE_KEYS = [SERVICE_NAME_KEY];

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function entries(value: unknown): JsonObject[] {
  return Array.isArray(value) ? value.filter(isObject) : [];
}

function routePatterns(value: unknown): string[] {
  if (!Array.isArray(value)) return [];

  return value.flatMap((route: unknown) => {
    if (typeof route === 'string') return [route];

    const pattern = isObject(route) ? route[ROUTE_PATTERN_KEY] : undefined;

    return typeof pattern === 'string' ? [pattern] : [];
  });
}

function checkResources(
  environment: string,
  settings: JsonObject,
  key: string,
  nameKey: string,
  entryKeys: string[],
): string[] {
  const problems: string[] = [];

  const value = settings[key];

  if (value === undefined) return problems;

  if (!Array.isArray(value) || !value.every(isObject)) {
    return [`env.${environment}.${key} must be a list of objects.`];
  }

  const suffix = `-${environment}`;

  for (const entry of entries(value)) {
    for (const entryKey of Object.keys(entry)) {
      if (!entryKeys.includes(entryKey)) {
        problems.push(
          `env.${environment}.${key} uses "${entryKey}", which this check does not cover.`,
        );
      }
    }

    const name = entry[nameKey];

    if (typeof name !== 'string' || !name.endsWith(suffix)) {
      problems.push(
        `env.${environment}.${key} needs a ${nameKey} ending in "${suffix}".`,
      );
    }
  }

  return problems;
}

function identifiers(settings: JsonObject): Map<string, string> {
  const found = new Map<string, string>();

  const add = (key: string, uniqueKeys: string[]): void => {
    for (const entry of entries(settings[key])) {
      for (const uniqueKey of uniqueKeys) {
        const value = entry[uniqueKey];

        if (typeof value === 'string') {
          found.set(`${key} ${uniqueKey} "${value}"`, value);
        }
      }
    }
  };

  add(D1_KEY, D1_UNIQUE_KEYS);

  add(R2_KEY, R2_UNIQUE_KEYS);

  add(SERVICES_KEY, SERVICE_UNIQUE_KEYS);

  for (const pattern of routePatterns(settings[ROUTES_KEY])) {
    found.set(`${ROUTES_KEY} "${pattern}"`, pattern);
  }

  return found;
}

function topLevelProblems(config: Record<string, unknown>): string[] {
  return Object.keys(config)
    .filter((key) => !TOP_LEVEL_KEYS.includes(key))
    .map(
      (key) =>
        `"${key}" is not allowed at the top level; declare it for each environment under "${ENVIRONMENTS_KEY}".`,
    );
}

// Secrets declared as plain variables, and TEST-only values in PROD.
function variableProblems(
  environment: string,
  variables: JsonObject,
): string[] {
  const secrets = SECRET_NAMES.filter((name) => name in variables).map(
    (name) =>
      `env.${environment}.${VARIABLES_KEY}.${name} is a secret; set it with wrangler secret put.`,
  );

  const testOnly =
    environment === PROD_ENVIRONMENT
      ? Object.entries(TEST_ONLY_VALUES)
          .filter(([name, value]) => variables[name] === value)
          .map(
            ([name, value]) =>
              `env.${environment}.${VARIABLES_KEY}.${name} "${value}" is only allowed in TEST.`,
          )
      : [];

  return [...secrets, ...testOnly];
}

// The problems of one environment's own settings.
function environmentProblems(
  environment: string,
  settings: Record<string, unknown>,
): string[] {
  const problems = Object.keys(settings)
    .filter((key) => !ENVIRONMENT_KEYS.includes(key))
    .map(
      (key) =>
        `env.${environment} uses "${key}", which this check does not cover.`,
    );

  const variables = settings[VARIABLES_KEY];

  if (!isObject(variables) || variables[ENVIRONMENT_VARIABLE] !== environment) {
    problems.push(
      `env.${environment}.${VARIABLES_KEY}.${ENVIRONMENT_VARIABLE} must be "${environment}".`,
    );
  }

  if (isObject(variables)) {
    problems.push(...variableProblems(environment, variables));
  }

  return [
    ...problems,
    ...checkResources(
      environment,
      settings,
      D1_KEY,
      D1_NAME_KEY,
      D1_ENTRY_KEYS,
    ),
    ...checkResources(
      environment,
      settings,
      R2_KEY,
      R2_NAME_KEY,
      R2_ENTRY_KEYS,
    ),
    ...checkResources(
      environment,
      settings,
      SERVICES_KEY,
      SERVICE_NAME_KEY,
      SERVICE_ENTRY_KEYS,
    ),
  ];
}

// Records which environment uses each resource and reports one used by two environments.
function sharedResourceProblems(
  owners: Map<string, string>,
  environment: string,
  settings: Record<string, unknown>,
): string[] {
  const problems: string[] = [];

  for (const identifier of identifiers(settings).keys()) {
    const owner = owners.get(identifier) ?? environment;

    owners.set(identifier, owner);

    if (owner !== environment) {
      problems.push(
        `${identifier} is used by both ${owner} and ${environment}.`,
      );
    }
  }

  return problems;
}

export function findProblems(config: unknown): string[] {
  if (!isObject(config)) return ['The configuration must be a JSON object.'];

  const problems = topLevelProblems(config);

  const environments = config[ENVIRONMENTS_KEY];

  if (environments === undefined) return problems;

  if (!isObject(environments)) {
    return [...problems, `"${ENVIRONMENTS_KEY}" must be an object.`];
  }

  const owners = new Map<string, string>();

  for (const [environment, settings] of Object.entries(environments)) {
    if (!ENVIRONMENTS.includes(environment)) {
      problems.push(
        `Unknown environment "${environment}"; use ${ENVIRONMENTS.join(' or ')}.`,
      );
    } else if (isObject(settings)) {
      problems.push(
        ...environmentProblems(environment, settings),
        ...sharedResourceProblems(owners, environment, settings),
      );
    } else {
      problems.push(`env.${environment} must be an object.`);
    }
  }

  return problems;
}

export function checkFile(
  file: string,
  read: (file: string) => string,
): string[] {
  if (path.basename(file) !== CONFIG_FILE) {
    return [`${file}: use ${CONFIG_FILE} so this check can read it.`];
  }

  let config: unknown;

  try {
    config = JSON.parse(read(file));
  } catch {
    return [`${file}: not valid JSON.`];
  }

  return findProblems(config).map((problem) => `${file}: ${problem}`);
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const files = execFileSync(
    'git',
    [
      'ls-files',
      '--cached',
      '--others',
      '--exclude-standard',
      '-z',
      '--',
      ...CONFIG_FILE_PATTERNS,
    ],
    { cwd: ROOT, encoding: 'utf8' },
  )
    .split('\0')
    .filter(Boolean);

  const problems = files.flatMap((file) =>
    checkFile(file, (name) => readFileSync(path.join(ROOT, name), 'utf8')),
  );

  if (problems.length) {
    console.error(problems.join('\n'));

    process.exit(1);
  }

  console.log(`Checked ${files.length} Cloudflare configuration file(s).`);
}
