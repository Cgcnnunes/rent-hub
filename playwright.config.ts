import { defineConfig, devices } from '@playwright/test';

const PREVIEW_PORT = 3100;

const PREVIEW_URL = `http://127.0.0.1:${PREVIEW_PORT}`;

const PREBUILT_VARIABLE = 'WEB_EXPORT_PREBUILT';

const PREBUILT_VALUE = 'true';

const PREVIEW_COMMAND = `node apps/web/workerd-preview.ts ${PREVIEW_PORT}`;

const BUILD_COMMAND = 'npx nx run web:build';

const SERVER_COMMAND =
  process.env[PREBUILT_VARIABLE] === PREBUILT_VALUE
    ? PREVIEW_COMMAND
    : `${BUILD_COMMAND} && ${PREVIEW_COMMAND}`;

export default defineConfig({
  testDir: './apps/web/e2e',
  use: { ...devices['Desktop Chrome'], baseURL: PREVIEW_URL },
  webServer: {
    command: SERVER_COMMAND,
    reuseExistingServer: false,
    url: PREVIEW_URL,
  },
});
