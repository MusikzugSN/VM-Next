import { join } from 'node:path';

export const E2E_STATE_FILE = join(__dirname, '../../../dist/web-e2e/state.json');

export const e2eEnv = {
  baseUrl: process.env['E2E_BASE_URL'] ?? '',
  username: process.env['E2E_USERNAME'] ?? 'admin',
  password: process.env['E2E_PASSWORD'] ?? '',
};

export const e2eConfigured = (): boolean => !!e2eEnv.baseUrl && !!e2eEnv.password;
