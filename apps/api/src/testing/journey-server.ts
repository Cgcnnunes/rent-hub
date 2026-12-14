import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { build } from 'esbuild';
import { Miniflare } from 'miniflare';
import type { WorkerOptions } from 'miniflare';

import {
  EmailDeliveryEnum,
  WorkerEnvironmentEnum,
  WorkerSettingEnum,
} from '../infrastructure/cloudflare/index.ts';
import { assertLocalEnvironment } from '../infrastructure/local/index.ts';

import { applyMigrationsToD1 } from './d1-migrations.ts';
import { startJourneyNodeApi } from './journey-node-api.ts';
import { createScannerStandIn } from './scanner-stand-in.ts';

/*
 * Serves the website twice for the browser journeys, which run the whole stack with synthetic
 * users. Both times the website's own Worker, in local workerd, serves the static export and
 * forwards /api/* through its service binding: on the first port to the API's deployed entry in
 * the same workerd, on D1 and a local R2 bucket, and on the second port to the API's Node server,
 * on SQLite and local files. Neither has a malware scanner: the Worker calls a stand-in for the
 * scanner service, and the Node server has its own. Every start begins with empty data. Run it
 * with the two ports, after building the website.
 */

const ARGUMENT_OFFSET = 2;

const ASSETS_BINDING = 'ASSETS';

const API_BINDING = 'API';

const API_WORKER = 'api';

const WEBSITE_WORKER = 'web';

// The paths the website Worker runs for, as `assets.run_worker_first` in apps/web/wrangler.json.
const WEBSITE_WORKER_PATHS = ['/api/*'];

const COMPATIBILITY_DATE = '2026-07-30';

const HOST = '127.0.0.1';

// The same cost as the deployed TEST Worker.
const JOURNEY_PASSWORD_ITERATIONS = 100_000;

// The same limit as the deployed TEST Worker.
const JOURNEY_FILES_LIMIT_BYTES = 1_000_000_000;

const JOURNEY_IDENTIFIER_KEY = 'journey-test-identifier-key-of-32-characters';

const SHUTDOWN_SIGNALS = ['SIGINT', 'SIGTERM'] as const;

const PORT_COUNT = 2;

const WEBSITE_DIRECTORY = fileURLToPath(new URL('../../../web/out/', import.meta.url));

const API_ENTRY = fileURLToPath(new URL('./journey-worker.ts', import.meta.url));

const WEBSITE_ENTRY = fileURLToPath(new URL('../../../web/worker.ts', import.meta.url));

type ApiBinding = NonNullable<WorkerOptions['serviceBindings']>[string];

function isPort(value: number): boolean {
  return Number.isInteger(value) && value > 0;
}

function originOf(port: number): string {
  return `http://${HOST}:${port}`;
}

assertLocalEnvironment(process.env);

const portArguments = process.argv.slice(ARGUMENT_OFFSET);

const [workerPort, nodePort] = portArguments.map(Number);

if (portArguments.length !== PORT_COUNT || !isPort(workerPort) || !isPort(nodePort)) {
  throw new Error('Expected two port numbers');
}

if (!existsSync(WEBSITE_DIRECTORY)) {
  throw new Error('Static export not found; build the web app first');
}

async function bundle(entry: string): Promise<string> {
  const result = await build({
    bundle: true,
    entryPoints: [entry],
    format: 'esm',
    platform: 'browser',
    write: false,
  });

  return result.outputFiles[0].text;
}

const websiteScript = await bundle(WEBSITE_ENTRY);

/** The website's Worker as deployed, with its API binding pointing at the given API. */
function website(api: ApiBinding): WorkerOptions {
  return {
    assets: {
      // The same handling as the website's own Worker in apps/web/wrangler.json.
      assetConfig: {
        has_static_routing: true,
        html_handling: 'auto-trailing-slash',
        not_found_handling: '404-page',
      },
      binding: ASSETS_BINDING,
      directory: WEBSITE_DIRECTORY,
      routerConfig: {
        has_user_worker: true,
        invoke_user_worker_ahead_of_assets: false,
        static_routing: { user_worker: WEBSITE_WORKER_PATHS },
      },
    },
    compatibilityDate: COMPATIBILITY_DATE,
    modules: true,
    name: WEBSITE_WORKER,
    script: websiteScript,
    serviceBindings: { [API_BINDING]: api },
  };
}

const scanner = createScannerStandIn();

const workerStack = new Miniflare({
  host: HOST,
  port: workerPort,
  workers: [
    // The first Worker receives the requests, as the website's address does when deployed.
    website(API_WORKER),
    {
      bindings: {
        ...scanner.settings,
        [WorkerSettingEnum.APP_ORIGIN]: originOf(workerPort),
        [WorkerSettingEnum.EMAIL_DELIVERY]: EmailDeliveryEnum.OUTBOX,
        [WorkerSettingEnum.FILES_LIMIT_BYTES]: String(JOURNEY_FILES_LIMIT_BYTES),
        [WorkerSettingEnum.IDENTIFIER_KEY]: JOURNEY_IDENTIFIER_KEY,
        [WorkerSettingEnum.PASSWORD_ITERATIONS]: String(JOURNEY_PASSWORD_ITERATIONS),
        [WorkerSettingEnum.RENT_HUB_ENV]: WorkerEnvironmentEnum.TEST,
      },
      compatibilityDate: COMPATIBILITY_DATE,
      d1Databases: [WorkerSettingEnum.DB],
      modules: true,
      name: API_WORKER,
      outboundService: scanner.outbound,
      r2Buckets: [WorkerSettingEnum.FILES],
      script: await bundle(API_ENTRY),
    },
  ],
});

const nodeApi = await startJourneyNodeApi(HOST, {
  appOrigin: originOf(nodePort),
  identifierKey: JOURNEY_IDENTIFIER_KEY,
  passwordIterations: JOURNEY_PASSWORD_ITERATIONS,
});

const nodeStack = new Miniflare({
  host: HOST,
  port: nodePort,
  workers: [website({ external: { address: nodeApi.address, http: {} } })],
});

await Promise.all([workerStack.ready, nodeStack.ready]);

await applyMigrationsToD1(await workerStack.getD1Database(WorkerSettingEnum.DB, API_WORKER));

// tests/journeys/playwright.config.ts waits for this line before the journeys start.
console.info(
  `Journey servers ready: API in workerd at ${originOf(workerPort)}, API in Node.js at ${originOf(nodePort)}`,
);

async function stop(): Promise<void> {
  await Promise.all([workerStack.dispose(), nodeStack.dispose()]);

  nodeApi.server.close();

  process.exit(0);
}

for (const signal of SHUTDOWN_SIGNALS) {
  process.once(signal, () => void stop());
}
