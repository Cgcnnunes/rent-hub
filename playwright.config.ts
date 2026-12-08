import { defineConfig, devices } from '@playwright/test';

const PREVIEW_PORT = 3100;

const PREVIEW_URL = `http://127.0.0.1:${PREVIEW_PORT}`;

export default defineConfig({
  testDir: './apps/web/e2e',
  use: { ...devices['Desktop Chrome'], baseURL: PREVIEW_URL },
  webServer: {
    command: `npx nx run web:build && node apps/web/workerd-preview.ts ${PREVIEW_PORT}`,
    reuseExistingServer: false,
    url: PREVIEW_URL,
  },
});
