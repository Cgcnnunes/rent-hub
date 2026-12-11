import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { build } from 'esbuild';
import { Miniflare } from 'miniflare';

import {
  EmailDeliveryEnum,
  WorkerEnvironmentEnum,
  WorkerSettingEnum,
} from '../infrastructure/cloudflare/index.ts';
import { assertLocalEnvironment } from '../infrastructure/local/index.ts';

import { applyMigrationsToD1 } from './d1-migrations.ts';

/*
 * Runs the website's Worker and the API's Worker in one local workerd, linked by the same service
 * binding as when deployed, so that the browser journeys run the whole stack with synthetic users.
 * The website Worker serves the static export and forwards /api/* to the API Worker, which runs
 * the deployed entry on D1. Every start begins with an empty database. Run it with the port to
 * listen on, after building the website.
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
const JOURNEY_PASSWORD_ITERATIONS = '100000';

const JOURNEY_IDENTIFIER_KEY = 'journey-test-identifier-key-of-32-characters';

const SHUTDOWN_SIGNALS = ['SIGINT', 'SIGTERM'] as const;

const WEBSITE_DIRECTORY = fileURLToPath(new URL('../../../web/out/', import.meta.url));

const API_ENTRY = fileURLToPath(new URL('./journey-worker.ts', import.meta.url));

const WEBSITE_ENTRY = fileURLToPath(new URL('../../../web/worker.ts', import.meta.url));

assertLocalEnvironment(process.env);

const [portArgument, ...extraArguments] = process.argv.slice(ARGUMENT_OFFSET);

const port = Number(portArgument);

if (extraArguments.length > 0 || !Number.isInteger(port) || port < 1) {
  throw new Error('Expected the port number');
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

const origin = `http://${HOST}:${port}`;

const worker = new Miniflare({
  host: HOST,
  port,
  workers: [
    // The first Worker receives the requests, as the website's address does when deployed.
    {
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
      script: await bundle(WEBSITE_ENTRY),
      serviceBindings: { [API_BINDING]: API_WORKER },
    },
    {
      bindings: {
        [WorkerSettingEnum.APP_ORIGIN]: origin,
        [WorkerSettingEnum.EMAIL_DELIVERY]: EmailDeliveryEnum.OUTBOX,
        [WorkerSettingEnum.IDENTIFIER_KEY]: JOURNEY_IDENTIFIER_KEY,
        [WorkerSettingEnum.PASSWORD_ITERATIONS]: JOURNEY_PASSWORD_ITERATIONS,
        [WorkerSettingEnum.RENT_HUB_ENV]: WorkerEnvironmentEnum.TEST,
      },
      compatibilityDate: COMPATIBILITY_DATE,
      d1Databases: [WorkerSettingEnum.DB],
      modules: true,
      name: API_WORKER,
      script: await bundle(API_ENTRY),
    },
  ],
});

await worker.ready;

const database = await worker.getD1Database(WorkerSettingEnum.DB, API_WORKER);

await applyMigrationsToD1(database);

// tests/journeys/playwright.config.ts waits for this line before the journeys start.
console.info(`Website and API served by workerd at ${origin}`);

for (const signal of SHUTDOWN_SIGNALS) {
  process.once(signal, () => {
    void worker.dispose().then(() => process.exit(0));
  });
}
