import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { setTimeout as sleepFor } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { HttpStatusEnum } from '@rent-hub/contracts';

import { isObject } from './github-api.ts';
import { LIST_SEPARATOR } from './release-plan.ts';
import { credentialsFrom, signedInProblems } from './signed-in-check.ts';

export interface Check {
  name: string;
  url: string;
  status: number;
  contentType: string;
  json?: unknown;
  bodyIncludes?: string;
}

interface RetryOptions {
  sleep: (milliseconds: number) => Promise<unknown>;
  attempts?: number;
  intervalMs?: number;
}

interface VerifyOptions extends RetryOptions {
  fetcher: (url: string) => Promise<Response>;
}

const require = createRequire(import.meta.url);

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const HEALTH_PATH = '/api/v1/health';

const MISSING_API_PATH = '/api/v1/deployment-check-missing';

// Needs a session, so a configured API answers it without touching any record.
const SIGNED_IN_ONLY_PATH = '/api/v1/me';

// The environments whose API Worker has its whole configuration. PROD answers only its health
// check, and 503 SERVICE_UNAVAILABLE elsewhere, until it is configured: add it here then.
const CONFIGURED_API_ENVIRONMENTS = ['test'];

const UNAUTHENTICATED_CODE = '"code":"UNAUTHENTICATED"';

const UNAVAILABLE_CODE = '"code":"SERVICE_UNAVAILABLE"';

const MISSING_PAGE_PATH = '/deployment-check-missing';

const HEALTHY_BODY = { data: { status: 'ok' } };

const HTML_MARKER = '<!DOCTYPE html>';

const JSON_TYPE = 'application/json';

const HTML_TYPE = 'text/html';

const MESSAGE_ANNOTATION = 'workers/message';

const FULL_PERCENTAGE = 100;

const DEFAULT_ATTEMPTS = 18;

const DEFAULT_INTERVAL_MS = 5000;

// Five failed sign-ins block the deployment check account for 15 minutes; stay well below.
const SIGN_IN_ATTEMPTS = 3;

const OPTIONS = ['environment', 'api-url', 'web-url', 'commit', 'deployed'];

// What the API answers outside its health check: errors from the whole API, or 503 while unconfigured.
function apiChecks(apiUrl: string, environment: string): Check[] {
  if (!CONFIGURED_API_ENVIRONMENTS.includes(environment)) {
    return [
      {
        name: 'API unconfigured',
        url: `${apiUrl}${SIGNED_IN_ONLY_PATH}`,
        status: HttpStatusEnum.SERVICE_UNAVAILABLE,
        contentType: JSON_TYPE,
        bodyIncludes: UNAVAILABLE_CODE,
      },
    ];
  }

  return [
    {
      name: 'API unknown route',
      url: `${apiUrl}${MISSING_API_PATH}`,
      status: HttpStatusEnum.NOT_FOUND,
      contentType: JSON_TYPE,
    },
    {
      name: 'API signed-out request',
      url: `${apiUrl}${SIGNED_IN_ONLY_PATH}`,
      status: HttpStatusEnum.UNAUTHORIZED,
      contentType: JSON_TYPE,
      bodyIncludes: UNAUTHENTICATED_CODE,
    },
  ];
}

export function smokeChecks(
  apiUrl: string,
  webUrl: string,
  environment: string,
): Check[] {
  return [
    {
      name: 'API health',
      url: `${apiUrl}${HEALTH_PATH}`,
      status: HttpStatusEnum.OK,
      contentType: JSON_TYPE,
      json: HEALTHY_BODY,
    },
    {
      name: 'Website start page',
      url: `${webUrl}/`,
      status: HttpStatusEnum.OK,
      contentType: HTML_TYPE,
      bodyIncludes: HTML_MARKER,
    },
    {
      name: 'Website unknown page',
      url: `${webUrl}${MISSING_PAGE_PATH}`,
      status: HttpStatusEnum.NOT_FOUND,
      contentType: HTML_TYPE,
      bodyIncludes: HTML_MARKER,
    },
    {
      name: 'Website forwards the API',
      url: `${webUrl}${HEALTH_PATH}`,
      status: HttpStatusEnum.OK,
      contentType: JSON_TYPE,
      json: HEALTHY_BODY,
    },
    ...apiChecks(apiUrl, environment),
  ];
}

export async function runCheck(
  check: Check,
  fetcher: VerifyOptions['fetcher'],
): Promise<string | null> {
  let response: Response;

  try {
    response = await fetcher(check.url);
  } catch {
    return `${check.name}: no answer from ${check.url}.`;
  }

  if (response.status !== check.status) {
    return `${check.name}: expected status ${check.status}, got ${response.status}.`;
  }

  const contentType = response.headers.get('content-type') ?? '';

  if (!contentType.startsWith(check.contentType)) {
    return `${check.name}: expected ${check.contentType}, got "${contentType}".`;
  }

  const body = await response.text();

  if (check.bodyIncludes && !body.includes(check.bodyIncludes)) {
    return `${check.name}: the body does not contain "${check.bodyIncludes}".`;
  }

  if (check.json !== undefined) {
    let parsed: unknown;

    try {
      parsed = JSON.parse(body);
    } catch {
      return `${check.name}: the body is not JSON.`;
    }

    if (!isDeepStrictEqual(parsed, check.json)) {
      return `${check.name}: unexpected JSON body.`;
    }
  }

  return null;
}

export async function verify(
  checks: Check[],
  { fetcher, ...options }: VerifyOptions,
): Promise<string[]> {
  let pending = checks;

  return retry(async () => {
    const results = await Promise.all(
      pending.map((check) => runCheck(check, fetcher)),
    );

    pending = pending.filter((_, index) => results[index] !== null);

    return results.filter((result) => result !== null);
  }, options);
}

// Runs a task until it reports no problems: a new version takes a few seconds to reach every
// Cloudflare location, and Wrangler to report it.
export async function retry(
  task: () => Promise<string[]> | string[],
  {
    sleep,
    attempts = DEFAULT_ATTEMPTS,
    intervalMs = DEFAULT_INTERVAL_MS,
  }: RetryOptions,
): Promise<string[]> {
  let problems: string[] = [];

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    problems = await task();

    if (!problems.length) return [];

    if (attempt < attempts) await sleep(intervalMs);
  }

  return problems;
}

// The deployed apps whose live version is not the given commit.
export function versionProblems(
  apps: string[],
  commit: string,
  statusOf: (app: string) => unknown,
): string[] {
  return apps.flatMap((app) => {
    const live = deployedCommit(statusOf(app));

    return live === commit
      ? []
      : [`${app}: the live version is ${live ?? 'unknown'}, not ${commit}.`];
  });
}

export function deployedCommit(status: unknown): string | null {
  if (!isObject(status) || !Array.isArray(status.versions)) return null;

  const live = status.versions.some(
    (version: unknown) =>
      isObject(version) && version.percentage === FULL_PERCENTAGE,
  );

  const message = isObject(status.annotations)
    ? status.annotations[MESSAGE_ANNOTATION]
    : undefined;

  return live && typeof message === 'string' ? message : null;
}

function readOptions(): Record<string, string> {
  const values: Record<string, string> = {};

  for (const name of OPTIONS) {
    const index = process.argv.indexOf(`--${name}`);

    const value = index < 0 ? undefined : process.argv[index + 1];

    if (value === undefined) throw new Error(`--${name} is required.`);

    values[name] = value;
  }

  return values;
}

export function deploymentStatus(app: string, environment: string): unknown {
  const wrangler = path.resolve(
    path.dirname(require.resolve('wrangler/package.json')),
    require('wrangler/package.json').bin.wrangler,
  );

  return JSON.parse(
    execFileSync(
      process.execPath,
      [wrangler, 'deployments', 'status', '--env', environment, '--json'],
      { cwd: path.join(ROOT, 'apps', app), encoding: 'utf8' },
    ),
  );
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const options = readOptions();

  const apps = options.deployed.split(LIST_SEPARATOR).filter(Boolean);

  const problems = await retry(
    () =>
      versionProblems(apps, options.commit, (app) =>
        deploymentStatus(app, options.environment),
      ),
    { sleep: sleepFor },
  );

  if (!problems.length) {
    console.log(`Live version of ${apps.join(', ')}: ${options.commit}.`);
  }

  problems.push(
    ...(await verify(
      smokeChecks(options['api-url'], options['web-url'], options.environment),
      {
        fetcher: (url) => fetch(url, { redirect: 'manual' }),
        sleep: sleepFor,
      },
    )),
  );

  // Only an environment whose API is configured can sign in.
  if (CONFIGURED_API_ENVIRONMENTS.includes(options.environment)) {
    problems.push(
      ...(await retry(
        () =>
          signedInProblems(
            options['web-url'],
            credentialsFrom(process.env),
            (url, init) => fetch(url, { ...init, redirect: 'manual' }),
          ),
        { attempts: SIGN_IN_ATTEMPTS, sleep: sleepFor },
      )),
    );
  }

  if (problems.length) {
    console.error(problems.join('\n'));

    process.exit(1);
  }

  console.log('The deployed environment answers as expected.');
}
