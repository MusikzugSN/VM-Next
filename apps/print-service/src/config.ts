import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

import { PRINT_SERVICE_PORT } from '@vm-web/shared';

export interface ServiceConfig {
  allowedOrigin: string;
  port: number;
  dataDir: string;
  maxPdfBytes: number;
  retentionDays: number;
}

export const MAX_PDF_BYTES = 200 * 1024 * 1024;
export const RETENTION_DAYS = 30;

interface FileConfig {
  allowedOrigin?: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env, home = homedir()): ServiceConfig {
  const configDir = join(env['XDG_CONFIG_HOME'] || join(home, '.config'), 'vm-web-print');
  const dataDir = join(env['XDG_DATA_HOME'] || join(home, '.local', 'share'), 'vm-web-print');
  const file = readFileConfig(join(configDir, 'config.json'));
  const origin = (env['VMWEB_PRINT_ORIGIN'] || file.allowedOrigin || '').trim();
  if (!origin) {
    throw new Error(
      `Keine VM-Web-Adresse eingetragen. Lege ${join(configDir, 'config.json')} an mit {"allowedOrigin": "https://deine-vm-web-adresse"} oder setze VMWEB_PRINT_ORIGIN.`,
    );
  }
  return { allowedOrigin: normalizeOrigin(origin), port: PRINT_SERVICE_PORT, dataDir, maxPdfBytes: MAX_PDF_BYTES, retentionDays: RETENTION_DAYS };
}

function readFileConfig(path: string): FileConfig {
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as FileConfig;
  } catch {
    return {};
  }
}

export function normalizeOrigin(value: string): string {
  const url = new URL(value);
  return url.origin;
}
