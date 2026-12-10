import { defineConfig, devices } from '@playwright/test';

const JOURNEY_PORT = 3200;

const JOURNEY_URL = `http://127.0.0.1:${JOURNEY_PORT}`;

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
    url: JOURNEY_URL,
  },
  workers: 1,
});
