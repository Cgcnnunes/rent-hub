import { build } from 'esbuild';
import { Miniflare } from 'miniflare';

import {
  EmailDeliveryEnum,
  WorkerEnvironmentEnum,
  WorkerSettingEnum,
} from '../infrastructure/cloudflare/index.ts';

import { applyMigrationsToD1 } from './d1-migrations.ts';
import { TEST_APP_ORIGIN } from './fixtures.ts';

const WORKER_ENTRY = 'apps/api/src/worker.ts';

const COMPATIBILITY_DATE = '2026-07-30';

// Where Miniflare lets a test trigger the scheduled handler.
const SCHEDULED_PATH = 'http://localhost/cdn-cgi/handler/scheduled';

/** Settings of a TEST Worker; the hashing cost is lower than deployed only to keep the tests quick. */
export const TEST_WORKER_SETTINGS: Readonly<Record<string, string>> = {
  [WorkerSettingEnum.APP_ORIGIN]: TEST_APP_ORIGIN,
  [WorkerSettingEnum.EMAIL_DELIVERY]: EmailDeliveryEnum.OUTBOX,
  [WorkerSettingEnum.IDENTIFIER_KEY]: 'workerd-test-identifier-key-0123456789',
  [WorkerSettingEnum.PASSWORD_ITERATIONS]: '100000',
  [WorkerSettingEnum.RENT_HUB_ENV]: WorkerEnvironmentEnum.TEST,
};

export interface WorkerRuntime {
  worker: Miniflare;

  // Runs the Worker's scheduled handler once and returns the status of Miniflare's trigger.
  scheduled(): Promise<number>;
}

/** Starts the deployed Worker entry in local workerd with the settings given and, with `database`, a migrated D1. */
export async function startWorker(
  settings: Readonly<Record<string, string>>,
  database = true,
): Promise<WorkerRuntime> {
  const result = await build({
    bundle: true,
    entryPoints: [WORKER_ENTRY],
    format: 'esm',
    platform: 'browser',
    write: false,
  });

  const worker = new Miniflare({
    bindings: settings,
    compatibilityDate: COMPATIBILITY_DATE,
    d1Databases: database ? [WorkerSettingEnum.DB] : [],
    modules: true,
    script: result.outputFiles[0].text,
    unsafeTriggerHandlers: true,
  });

  await worker.ready;

  if (database) {
    await applyMigrationsToD1(await worker.getD1Database(WorkerSettingEnum.DB));
  }

  return {
    async scheduled() {
      const response = await worker.dispatchFetch(SCHEDULED_PATH);

      await response.arrayBuffer();

      return response.status;
    },
    worker,
  };
}
