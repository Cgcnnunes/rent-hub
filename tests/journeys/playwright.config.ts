import { defineConfig, devices } from '@playwright/test';

const JOURNEY_PORT = 3200;

const JOURNEY_URL = `http://127.0.0.1:${JOURNEY_PORT}`;

// What the journey server prints once the database is migrated. The website answers before that,
// and Playwright starts as soon as either the address or the output is ready, so the config waits
// only for the output; otherwise the first journey can reach a database without tables.
const SERVER_READY = /served by workerd/;

// Relative to this file, as Playwright resolves it.
const WORKSPACE_ROOT = '../..';

// The journeys share one database, so they run one after the other.
export default defineConfig({
  testDir: './e2e',
  use: { ...devices['Desktop Chrome'], baseURL: JOURNEY_URL },
  webServer: {
    command: `npx nx run web:build && node apps/api/src/testing/journey-server.ts ${JOURNEY_PORT}`,
    cwd: WORKSPACE_ROOT,
    reuseExistingServer: false,
    wait: { stdout: SERVER_READY },
  },
  workers: 1,
});
