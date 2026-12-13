import { defineConfig, devices } from '@playwright/test';

import { JourneyTagEnum } from './e2e';

// The website with the API's deployed entry in local workerd, and with the API's Node server.
const WORKER_PORT = 3200;

const NODE_PORT = 3201;

const HOST_URL = 'http://127.0.0.1';

// What the journey server prints once both databases are migrated. The website answers before that,
// and Playwright starts as soon as either the address or the output is ready, so the config waits
// only for the output; otherwise the first journey can reach a database without tables.
const SERVER_READY = /Journey servers ready/;

// Relative to this file, as Playwright resolves it.
const WORKSPACE_ROOT = '../..';

// The journeys of one runtime share its database, so they run one after the other.
const ONE_AT_A_TIME = 1;

// The two runtimes share nothing, so they run side by side.
const RUNTIME_COUNT = 2;

export default defineConfig({
  projects: [
    {
      grepInvert: new RegExp(JourneyTagEnum.UPLOADS_ON),
      name: 'worker',
      use: { baseURL: `${HOST_URL}:${WORKER_PORT}` },
      workers: ONE_AT_A_TIME,
    },
    {
      grepInvert: new RegExp(JourneyTagEnum.UPLOADS_OFF),
      name: 'node',
      use: { baseURL: `${HOST_URL}:${NODE_PORT}` },
      workers: ONE_AT_A_TIME,
    },
  ],
  testDir: './e2e',
  use: devices['Desktop Chrome'],
  webServer: {
    command: `npx nx run web:build && node apps/api/src/testing/journey-server.ts ${WORKER_PORT} ${NODE_PORT}`,
    cwd: WORKSPACE_ROOT,
    reuseExistingServer: false,
    wait: { stdout: SERVER_READY },
  },
  workers: RUNTIME_COUNT,
});
