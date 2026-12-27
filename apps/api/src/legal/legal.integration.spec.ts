import { DEFAULT_JOIN_SETTINGS, EMPTY_IMPRINT_DATA, EMPTY_PRIVACY_DATA } from '@vm-web/shared';
import { eq, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/mysql2';
import { migrate } from 'drizzle-orm/mysql2/migrator';
import { createPool } from 'mysql2/promise';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { uuidv7 } from '../common/ids/uuid-v7';
import type { Database } from '../db/database';
import * as schema from '../db/schema';
import { FULL_IMPRINT, FULL_PRIVACY } from '../testing/legal-fixtures';
import { LibraryBuilder } from '../testing/library-builder';
import { createTestDatabase, TEST_DATABASE_URL, type TestDatabase } from '../testing/test-database';
import { loadShippedTemplate } from './legal-templates';
import { DrizzleLegalStore } from './legal.store';

const MIGRATIONS = join(__dirname, '../../drizzle');

describe.skipIf(!TEST_DATABASE_URL)('Legal store and migration (TEST_DATABASE_URL)', () => {
  let testDb: TestDatabase;
  let store: DrizzleLegalStore;

  beforeAll(async () => {
    testDb = await createTestDatabase('legal');
    store = new DrizzleLegalStore(testDb.db);
  });
  afterAll(() => testDb.close());

  it('starts empty without rows', async () => {
    const state = await store.get();
    expect(state.documents.imprint).toMatchObject({ mode: null, url: null, acceptedTemplate: null });
    expect(state.imprintData).toEqual(EMPTY_IMPRINT_DATA);
    expect(state.privacyData).toEqual(EMPTY_PRIVACY_DATA);
  });

  it('stores settings, the accepted template and „Stand“', async () => {
    await store.saveSettings({
      documents: { imprint: { mode: 'generated', url: null }, privacy: { mode: 'link', url: 'https://mv.example/datenschutz' } },
      imprintData: FULL_IMPRINT,
      privacyData: FULL_PRIVACY,
    });
    const template = loadShippedTemplate('imprint');
    const at = new Date('2026-11-24T10:00:00Z');
    await store.accept('imprint', template, at);
    await store.setPublished('imprint', 'hash-1', '2026-11-24');

    const state = await store.get();
    expect(state.imprintData).toEqual(FULL_IMPRINT);
    expect(state.privacyData).toEqual(FULL_PRIVACY);
    expect(state.documents.privacy).toMatchObject({ mode: 'link', url: 'https://mv.example/datenschutz' });
    expect(state.documents.imprint).toEqual({ mode: 'generated', url: null, acceptedTemplate: template, acceptedAt: at, publishedHash: 'hash-1', asOf: '2026-11-24' });

    await store.saveSettings({
      documents: { imprint: { mode: 'generated', url: null }, privacy: { mode: null, url: null } },
      imprintData: FULL_IMPRINT,
      privacyData: FULL_PRIVACY,
    });
    expect((await store.get()).documents.imprint.acceptedTemplate?.version).toBe(template.version);
  });

  it('follows the custom member fields and the online application (V-2, V-31)', async () => {
    const field = { id: uuidv7(), entity: schema.FIELD_ENTITY.member, name: 'Kleidergröße', purpose: 'Bestellung der Vereinskleidung', type: 'text' as const, position: 0 };
    await testDb.db.insert(schema.fieldDefinitions).values(field);
    expect(await store.memberFields()).toEqual([{ name: field.name, purpose: field.purpose }]);
    await testDb.db.update(schema.fieldDefinitions).set({ name: 'Größe' }).where(eq(schema.fieldDefinitions.id, field.id));
    expect(await store.memberFields()).toEqual([{ name: 'Größe', purpose: field.purpose }]);
    await testDb.db.delete(schema.fieldDefinitions).where(eq(schema.fieldDefinitions.id, field.id));
    expect(await store.memberFields()).toEqual([]);

    const join = async (enabled: boolean) => {
      const joinSettings = { ...DEFAULT_JOIN_SETTINGS, enabled, confirmDays: 5 };
      await testDb.db.insert(schema.memberSettings).values({ id: 1, joinSettings }).onDuplicateKeyUpdate({ set: { joinSettings } });
      return store.applicationConfirmDays();
    };
    expect(await store.applicationConfirmDays()).toBeNull();
    expect(await join(true)).toBe(5);
    expect(await join(false)).toBeNull();
  });

  it('knows the accounting as soon as there is an account (BU-17)', async () => {
    await testDb.db.insert(schema.accountingSettings).values({ id: 1, claimIbanDays: 45 }).onDuplicateKeyUpdate({ set: { claimIbanDays: 45 } });
    expect(await store.accountingUse()).toBeNull();
    const ensembleId = await new LibraryBuilder(testDb.db).ensemble('Verein', null);
    await testDb.db.insert(schema.accountingAccounts).values({ id: uuidv7(), name: 'Barkasse', type: 'cash', numberPrefix: '', ensembleId, openingCents: 0, openingOn: '2026-01-01', warnNegative: true });
    expect(await store.accountingUse()).toEqual({ claimIbanDays: 45 });
  });

  it('knows whether e-mails about claims go out (BU-19)', async () => {
    await testDb.db.insert(schema.accountingSettings).values({ id: 1 }).onDuplicateKeyUpdate({ set: { claimMails: true } });
    expect(await store.claimMails()).toBe(false);
    const ensembleId = uuidv7();
    await testDb.db.insert(schema.ensembles).values({ id: ensembleId, name: 'Verein', isRoot: true });
    await testDb.db.insert(schema.accountingAccounts).values({ id: uuidv7(), name: 'Kasse', type: 'cash', numberPrefix: '', ensembleId, openingCents: 0, openingOn: '2026-01-01', warnNegative: true });
    expect(await store.claimMails()).toBe(true);
    await testDb.db.update(schema.accountingSettings).set({ claimMails: false });
    expect(await store.claimMails()).toBe(false);
  });

  it('rejects unknown modes in the database', async () => {
    await expect(testDb.db.execute(sql`update legal_documents set mode = 'other' where document = 'imprint'`)).rejects.toThrow();
  });

  it('moves the links of S-4 into link mode (migration 0001_legal)', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'vmweb-mig-'));
    const base = new URL(TEST_DATABASE_URL as string);
    const name = `${base.pathname.slice(1)}_legal_migration`;
    const admin = createPool(TEST_DATABASE_URL as string);
    await admin.query(`drop database if exists \`${name}\``);
    await admin.query(`create database \`${name}\``);
    await admin.end();
    const url = new URL(base);
    url.pathname = `/${name}`;
    const pool = createPool(url.toString());
    try {
      const db = drizzle({ client: pool, schema, mode: 'default' }) as unknown as Database;
      await cp(MIGRATIONS, dir, { recursive: true });
      const journalFile = join(dir, 'meta/_journal.json');
      const journal = JSON.parse(await readFile(journalFile, 'utf8'));
      journal.entries = journal.entries.filter((e: { tag: string }) => e.tag < '0001_legal');
      await writeFile(journalFile, JSON.stringify(journal));
      await migrate(db, { migrationsFolder: dir });
      await pool.query(
        `insert into club_settings (id, club_name, imprint_url, privacy_url) values (1, 'MV', 'https://mv.example/impressum', null)`,
      );

      await migrate(db, { migrationsFolder: MIGRATIONS });
      const state = await new DrizzleLegalStore(db).get();
      expect(state.documents.imprint).toMatchObject({ mode: 'link', url: 'https://mv.example/impressum' });
      expect(state.documents.privacy).toMatchObject({ mode: null, url: null });
      const [columns] = await pool.query(
        `select column_name as name from information_schema.columns where table_schema = database() and table_name = 'club_settings'`,
      );
      expect((columns as { name: string }[]).map((r) => r.name)).not.toContain('imprint_url');
    } finally {
      await pool.end();
      await rm(dir, { recursive: true, force: true });
    }
  });
});
