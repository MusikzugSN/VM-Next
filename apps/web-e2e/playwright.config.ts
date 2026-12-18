import { defineConfig } from '@playwright/test';

import { E2E_STATE_FILE } from './src/env';

export default defineConfig({
  testDir: './src',
  outputDir: '../../dist/web-e2e/results',
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  reporter: [['list']],
  globalSetup: './src/global-setup.ts',
  use: {
    baseURL: process.env['E2E_BASE_URL'],
    storageState: E2E_STATE_FILE,
    viewport: { width: 1440, height: 900 },
    locale: 'de-DE',
  },
});
