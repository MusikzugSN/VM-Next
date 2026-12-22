import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

import { E2E_STATE_FILE, e2eConfigured, e2eEnv } from './env';

export default async function globalSetup(): Promise<void> {
  mkdirSync(dirname(E2E_STATE_FILE), { recursive: true });
  if (!e2eConfigured()) {
    writeFileSync(E2E_STATE_FILE, JSON.stringify({ cookies: [], origins: [] }));
    return;
  }
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto(`${e2eEnv.baseUrl}/internal/v1/auth/login?returnTo=%2Fme`);
  await page.locator('input[name="username"]').fill(e2eEnv.username);
  await page.locator('input[name="password"]').fill(e2eEnv.password);
  await page.locator('input[name="password"]').press('Enter');
  await page.waitForURL(`${e2eEnv.baseUrl}/me**`);
  await page.context().storageState({ path: E2E_STATE_FILE });
  await browser.close();
}
