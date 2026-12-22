import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MAINTENANCE_ORDER } from '../maintenance/maintenance-tasks';
import { createTestDatabase, TEST_DATABASE_URL, type TestDatabase } from '../testing/test-database';

describe.skipIf(!TEST_DATABASE_URL)('AppModule (S-5, TEST_DATABASE_URL)', () => {
  let testDb: TestDatabase;
  let app: INestApplication;
  let storage: string;
  const environment = { ...process.env };

  beforeAll(async () => {
    testDb = await createTestDatabase('boot');
    storage = await mkdtemp(join(tmpdir(), 'vmweb-boot-'));
    const url = new URL(TEST_DATABASE_URL as string);
    url.pathname += '_boot';
    Object.assign(process.env, {
      NODE_ENV: 'test',
      APP_TIMEZONE: 'Europe/Berlin',
      PUBLIC_BASE_URL: 'http://localhost:4200',
      DATABASE_URL: url.toString(),
      DB_MIGRATE_ON_START: 'false',
      FILE_STORAGE_PATH: storage,
      OIDC_ISSUER_URL: 'https://example.invalid',
      OIDC_CLIENT_ID: 'boot',
    });
    const { AppModule } = await import('./app.module');
    app = (await Test.createTestingModule({ imports: [AppModule] }).compile()).createNestApplication({ logger: false });
    await app.listen(0, '127.0.0.1');
  });

  afterAll(async () => {
    await app?.close();
    await testDb?.close();
    process.env = environment;
    if (storage) await rm(storage, { recursive: true, force: true });
  });

  it('starts with all real modules and answers the health check', async () => {
    const response = await fetch(`${await app.getUrl()}/health`);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ status: 'ok' });
  });

  it('has a registered task for every maintenance step (V-23, V-25)', async () => {
    const { MaintenanceService } = await import('../maintenance/maintenance.service');
    const { results, failed } = await app.get(MaintenanceService).run('2026-12-22');
    expect(failed).toEqual([]);
    expect(Object.keys(results)).toEqual([...MAINTENANCE_ORDER]);
  });
});
