import { build } from 'esbuild';
import { Miniflare } from 'miniflare';
import type { Request as WorkerRequest, Response as WorkerResponse } from 'miniflare';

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

/** Settings of a TEST Worker, with the same hashing cost as deployed. */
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

export interface WorkerRuntimeOptions {
  // A migrated D1 bound as DB; on unless turned off.
  database?: boolean;
  // An empty local R2 bucket bound as FILES.
  files?: boolean;
  // Answers every request the Worker sends out, instead of the internet.
  outbound?: (request: WorkerRequest) => Promise<WorkerResponse>;
  // Cloudflare's send_email binding as EMAIL, which local workerd simulates without sending.
  sendEmail?: boolean;
}

/** Starts the deployed Worker entry in local workerd with the settings and bindings given. */
export async function startWorker(
  settings: Readonly<Record<string, string>>,
  { database = true, files = false, outbound, sendEmail = false }: WorkerRuntimeOptions = {},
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
    email: {
      send_email: sendEmail ? [{ name: WorkerSettingEnum.EMAIL }] : [],
    },
    modules: true,
    outboundService: outbound,
    r2Buckets: files ? [WorkerSettingEnum.FILES] : [],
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
