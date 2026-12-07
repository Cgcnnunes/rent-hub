import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './apps/web/e2e',
  use: { ...devices['Desktop Chrome'], baseURL: 'http://127.0.0.1:3100' },
  webServer: {
    command: 'npx nx run web:build && node apps/web/workerd-preview.ts 3100',
    reuseExistingServer: false,
    url: 'http://127.0.0.1:3100',
  },
});
