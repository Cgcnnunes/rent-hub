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
 * Serves the website's static export and the real API on D1 from one local workerd, so that the
 * browser journeys run the whole stack with synthetic users. Every start begins with an empty
 * database. Run it with the port to listen on, after building the website.
 */

const ARGUMENT_OFFSET = 2;

const ASSETS_BINDING = 'ASSETS';

const COMPATIBILITY_DATE = '2026-07-30';

const HOST = '127.0.0.1';

// Lower than in production only to keep the journeys quick; the cost is measured for #98.
const JOURNEY_PASSWORD_ITERATIONS = '100000';

const JOURNEY_IDENTIFIER_KEY = 'journey-test-identifier-key-of-32-characters';

const SHUTDOWN_SIGNALS = ['SIGINT', 'SIGTERM'] as const;

const WEBSITE_DIRECTORY = fileURLToPath(
  new URL('../../../web/out/', import.meta.url),
);

const WORKER_ENTRY = fileURLToPath(
  new URL('./journey-worker.ts', import.meta.url),
);

assertLocalEnvironment(process.env);

const [portArgument, ...extraArguments] = process.argv.slice(ARGUMENT_OFFSET);

const port = Number(portArgument);

if (extraArguments.length > 0 || !Number.isInteger(port) || port < 1) {
  throw new Error('Expected the port number');
}

if (!existsSync(WEBSITE_DIRECTORY)) {
  throw new Error('Static export not found; build the web app first');
}

const bundle = await build({
  bundle: true,
  entryPoints: [WORKER_ENTRY],
  format: 'esm',
  platform: 'browser',
  write: false,
});

const origin = `http://${HOST}:${port}`;

const worker = new Miniflare({
  assets: {
    // The same handling as the website's own Worker in apps/web/wrangler.json.
    assetConfig: {
      html_handling: 'auto-trailing-slash',
      not_found_handling: '404-page',
    },
    binding: ASSETS_BINDING,
    directory: WEBSITE_DIRECTORY,
    routerConfig: {
      has_user_worker: true,
      invoke_user_worker_ahead_of_assets: true,
    },
  },
  bindings: {
    [WorkerSettingEnum.APP_ORIGIN]: origin,
    [WorkerSettingEnum.EMAIL_DELIVERY]: EmailDeliveryEnum.OUTBOX,
    [WorkerSettingEnum.IDENTIFIER_KEY]: JOURNEY_IDENTIFIER_KEY,
    [WorkerSettingEnum.PASSWORD_ITERATIONS]: JOURNEY_PASSWORD_ITERATIONS,
    [WorkerSettingEnum.RENT_HUB_ENV]: WorkerEnvironmentEnum.TEST,
  },
  compatibilityDate: COMPATIBILITY_DATE,
  d1Databases: [WorkerSettingEnum.DB],
  host: HOST,
  modules: true,
  port,
  script: bundle.outputFiles[0].text,
});

await worker.ready;

const database = await worker.getD1Database(WorkerSettingEnum.DB);

await applyMigrationsToD1(database);

console.info(`Website and API served by workerd at ${origin}`);

for (const signal of SHUTDOWN_SIGNALS) {
  process.once(signal, () => {
    void worker.dispose().then(() => process.exit(0));
  });
}
