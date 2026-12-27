import { MulterModule } from '@nestjs/platform-express';
import { ALL_PERMISSIONS, CSRF_HEADER, LOGO_MAX_BYTES } from '@vm-web/shared';
import { eq } from 'drizzle-orm';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { members, memberships, roles, userVoices, users } from '../db/schema';
import { lineupTemplateFile } from '../seed/defaults';
import { loadLineupTemplate } from '../seed/lineup-template';
import { SeedService } from '../seed/seed.service';
import { ClubSettingsRepository } from '../settings/club-settings.repository';
import { FILE_STORAGE } from '../storage/file-storage';
import { FsFileStorage } from '../storage/fs-file-storage';
import { LibraryBuilder } from '../testing/library-builder';
import { createTestApp, type TestApp } from '../testing/test-app';
import { createTestDatabase, TEST_DATABASE_URL, type TestDatabase } from '../testing/test-database';
import { SystemConfigController, SystemEnsemblesController, SystemRolesController, SystemUsersController } from './system.controller';
import { logoMulterOptions, SYSTEM_PROVIDERS } from './system.module';
import { PrintRulesService } from '../print-rules/print-rules.service';
import { PrintRulesRepository } from '../print-rules/print-rules.repository';

const png = (width: number, height: number) => {
  const ihdr = Buffer.alloc(17);
  ihdr.writeUInt32BE(13, 0);
  ihdr.write('IHDR', 4, 'latin1');
  ihdr.writeUInt32BE(width, 8);
  ihdr.writeUInt32BE(height, 12);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), ihdr]);
};
const PNG = png(512, 512);

describe.skipIf(!TEST_DATABASE_URL)('Systemverwaltung (TEST_DATABASE_URL)', () => {
  let testDb: TestDatabase;
  let t: TestApp;
  let storageDir: string;
  let storage: FsFileStorage;
  const ids = {} as Record<string, string>;

  beforeAll(async () => {
    testDb = await createTestDatabase('system');
    storageDir = await mkdtemp(join(tmpdir(), 'vmweb-sys-'));
    storage = new FsFileStorage(storageDir);
    await storage.init();
    const seed = new SeedService(testDb.db);
    await seed.runInitialSeed(join(__dirname, '../../defaults/roles.default.json'));

    const roleId = async (key: string) => (await testDb.db.select().from(roles).where(eq(roles.defaultKey, key)))[0].id;
    for (const key of ['admin', 'musician', 'librarian', 'board']) ids[`role_${key}`] = await roleId(key);

    const b = new LibraryBuilder(testDb.db);
    ids.root = (await testDb.db.query.ensembles.findFirst())?.id as string;
    ids.orchestra = await b.ensemble('Hauptorchester', ids.root);
    ids.windClass = await b.ensemble('Bläserklasse', ids.orchestra);
    ids.youth = await b.ensemble('Jugendorchester', ids.root);

    ids.adam = await b.user('Adam', { isAdmin: true });
    ids.sara = await b.user('Sara');
    ids.bob = await b.user('Bob');
    ids.mia = await b.user('Mia');
    await b.member(ids.sara, ids.youth, ids.role_admin); // club rights via a role in another ensemble (F-1)
    await b.member(ids.bob, ids.orchestra, ids.role_board);
    await b.member(ids.mia, ids.orchestra, ids.role_musician);
    const trumpet = await b.instrument('Trompete');
    ids.tp1 = await b.voice(trumpet, 'Trompete 1 in B');
    ids.tp2 = await b.voice(trumpet, 'Trompete 2 in B');

    t = await createTestApp(
      {
        imports: [MulterModule.registerAsync({ useFactory: logoMulterOptions })],
        controllers: [SystemUsersController, SystemEnsemblesController, SystemRolesController, SystemConfigController],
        providers: [...SYSTEM_PROVIDERS, ClubSettingsRepository, PrintRulesService, PrintRulesRepository],
      },
      { database: testDb.db, providers: [{ provide: FILE_STORAGE, useValue: storage }] },
    );
  });

  afterAll(async () => {
    await t?.close();
    await testDb?.close();
    if (storageDir) await rm(storageDir, { recursive: true, force: true });
  });

  type Who = 'adam' | 'sara' | 'bob' | 'mia' | 'lu' | 'eli';
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const api = async (who: Who, path: string, body?: unknown): Promise<{ status: number; body: any }> => {
    const headers: Record<string, string> = await t.loginAs({ userId: ids[who] });
    const init: RequestInit = { headers };
    if (body !== undefined) {
      init.method = 'POST';
      headers['content-type'] = 'application/json';
      init.body = JSON.stringify(body);
    }
    const res = await fetch(`${t.baseUrl}/system/${path}`, init);
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : undefined };
  };
  const uploadLogo = async (who: Who, bytes: Buffer, name = 'logo.png') => {
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(bytes)]), name);
    const res = await fetch(`${t.baseUrl}/system/config/upload-logo`, { method: 'POST', headers: await t.loginAs({ userId: ids[who] }), body: form });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : undefined };
  };
  const names = (items: { name: string }[]) => items.map((i) => i.name);

  describe('permissions (R-4, R-6, F-1)', () => {
    const matrix = (): Array<[Who, string, unknown, number]> => [
      ['sara', 'user-table', undefined, 200],
      ['adam', 'user-table', undefined, 200],
      ['bob', 'user-table', undefined, 403],
      ['mia', 'user-table', undefined, 403],
      ['sara', 'user-assignment-options', undefined, 200],
      ['bob', 'user-assignment-options', undefined, 403],
      ['sara', `users/${ids.mia}/set-admin`, { isAdmin: true }, 403], // admin flag only (R-6)
      ['sara', 'ensemble-list', undefined, 200],
      ['bob', 'ensemble-list', undefined, 200], // member.view (R-3)
      ['mia', 'ensemble-list', undefined, 403],
      ['sara', 'ensemble-options', undefined, 200],
      ['bob', 'ensemble-options', undefined, 403],
      ['bob', `ensembles/${ids.orchestra}/details`, undefined, 200], // member.view (R-3)
      ['bob', `ensembles/${ids.orchestra}/members`, undefined, 200],
      ['bob', `ensembles/${ids.windClass}/members`, undefined, 200], // inherited (F-3)
      ['bob', `ensembles/${ids.youth}/members`, undefined, 404],
      ['mia', `ensembles/${ids.orchestra}/members`, undefined, 404],
      ['bob', `ensembles/${ids.orchestra}/lineup`, undefined, 403],
      ['bob', 'ensembles/create', { name: 'x', parentId: ids.root }, 403],
      ['sara', 'role-list', undefined, 200],
      ['mia', 'role-list', undefined, 403],
      ['bob', 'roles/create', { name: 'x' }, 403],
      ['sara', 'config', undefined, 200],
      ['bob', 'config', undefined, 403],
      ['mia', 'config/update-uploads', { defaultImageMode: 'bw' }, 403],
      ['sara', `users/${ids.bob}/details`, undefined, 200],
      ['mia', `users/${ids.bob}/details`, undefined, 403],
      ['mia', `users/${ids.bob}/set-membership`, { ensembleId: ids.youth, roleId: ids.role_musician }, 403],
      ['mia', `users/${ids.bob}/remove-membership`, { ensembleId: ids.orchestra }, 403],
      ['mia', `users/${ids.bob}/set-voices`, { voiceIds: [] }, 403],
      ['mia', `users/${ids.bob}/block`, {}, 403],
      ['mia', `users/${ids.bob}/unblock`, {}, 403],
      ['bob', `users/${ids.mia}/delete`, {}, 403],
      ['mia', `ensembles/${ids.youth}/details`, undefined, 404],
      ['bob', `ensembles/${ids.orchestra}/rename`, { name: 'x' }, 403],
      ['bob', `ensembles/${ids.windClass}/set-parent`, { parentId: ids.youth }, 403],
      ['bob', `ensembles/${ids.windClass}/archive`, {}, 403],
      ['bob', `ensembles/${ids.windClass}/unarchive`, {}, 403],
      ['bob', `ensembles/${ids.orchestra}/set-lineup`, { voices: [] }, 403],
      ['bob', `ensembles/${ids.orchestra}/apply-lineup-template`, {}, 403],
      ['sara', `ensembles/${ids.orchestra}/print-rules`, undefined, 200],
      ['bob', `ensembles/${ids.orchestra}/print-rules`, undefined, 403],
      ['bob', `ensembles/${ids.orchestra}/set-print-rules`, { rules: [{ fromPages: 1, mode: 'simplex' }] }, 403],
      ['bob', `ensembles/${ids.orchestra}/reset-print-rules`, {}, 403],
      ['sara', 'permission-catalog', undefined, 200],
      ['mia', 'permission-catalog', undefined, 403],
      ['sara', `roles/${ids.role_board}/details`, undefined, 200],
      ['mia', `roles/${ids.role_board}/details`, undefined, 403],
      ['bob', `roles/${ids.role_board}/rename`, { name: 'x' }, 403],
      ['bob', `roles/${ids.role_board}/set-permissions`, { permissions: [] }, 403],
      ['bob', `roles/${ids.role_board}/delete`, {}, 403],
      ['bob', `roles/${ids.role_board}/reset-to-default`, {}, 403],
      ['bob', 'roles/reset-defaults', {}, 403],
      ['sara', 'config/default-options', undefined, 200],
      ['mia', 'config/default-options', undefined, 403],
      ['mia', 'config/update-club', { clubName: 'x', loginBanner: null, loginAutoRedirect: false }, 403],
      ['mia', 'config/update-defaults', { defaultEnsembleId: null, defaultRoleId: null }, 403],
      ['mia', 'config/remove-logo', {}, 403],
    ];

    it('allows and forbids as expected', async () => {
      const failures: string[] = [];
      for (const [who, path, body, expected] of matrix()) {
        const res = await api(who, path, body);
        if (res.status !== expected) failures.push(`${who} ${path}: ${res.status} (expected ${expected})`);
      }
      expect(failures).toEqual([]);
    });
  });

  describe('users (S-1, A-5, R-1, R-6)', () => {
    it('lists users with memberships, voices and status; filters by ensemble, text and status', async () => {
      const all = (await api('sara', 'user-table')).body.items;
      expect(names(all)).toEqual(['Adam', 'Bob', 'Mia', 'Sara']);
      expect(all.find((u: { name: string }) => u.name === 'Mia')).toMatchObject({
        memberships: [{ ensemble: { id: ids.orchestra, name: 'Hauptorchester' }, role: { name: 'Musiker:in' } }],
        status: 'active',
        isAdmin: false,
      });
      expect(names((await api('sara', `user-table?ensembleId=${ids.orchestra}`)).body.items)).toEqual(['Bob', 'Mia']);
      expect(names((await api('sara', 'user-table?q=ADA')).body.items)).toEqual(['Adam']);
      const page = (await api('sara', 'user-table?limit=2')).body;
      expect(names((await api('sara', `user-table?limit=2&cursor=${page.nextCursor}`)).body.items)).toEqual(['Mia', 'Sara']);
    });

    it('assigns a role per ensemble (upsert) and removes memberships (R-1)', async () => {
      expect((await api('sara', `users/${ids.mia}/set-membership`, { ensembleId: ids.youth, roleId: ids.role_librarian })).status).toBe(204);
      expect((await api('sara', `users/${ids.mia}/set-membership`, { ensembleId: ids.youth, roleId: ids.role_board })).status).toBe(204);
      const details = (await api('sara', `users/${ids.mia}/details`)).body;
      expect(details.memberships.map((m: { ensemble: { name: string }; role: { name: string } }) => [m.ensemble.name, m.role.name])).toEqual([
        ['Hauptorchester', 'Musiker:in'],
        ['Jugendorchester', 'Vorstand'],
      ]);
      expect((await api('sara', `users/${ids.mia}/remove-membership`, { ensembleId: ids.youth })).status).toBe(204);
      expect((await api('sara', `users/${ids.mia}/remove-membership`, { ensembleId: ids.youth })).status).toBe(404);
      expect((await api('sara', `users/${ids.mia}/set-membership`, { ensembleId: ids.youth, roleId: ids.orchestra })).status).toBe(404);
    });

    it('refuses memberships and moves outside the own ensembles (F-1)', async () => {
      expect((await api('sara', `users/${ids.sara}/set-membership`, { ensembleId: ids.root, roleId: ids.role_admin })).status).toBe(403);
      expect((await api('sara', `users/${ids.sara}/set-membership`, { ensembleId: ids.orchestra, roleId: ids.role_admin })).status).toBe(403);
      expect((await api('sara', `users/${ids.mia}/remove-membership`, { ensembleId: ids.orchestra })).status).toBe(403);
      expect((await api('sara', `ensembles/${ids.orchestra}/set-parent`, { parentId: ids.youth })).status).toBe(403);
      expect(await testDb.db.select().from(memberships).where(eq(memberships.userId, ids.sara))).toHaveLength(1);

      const options = names((await api('sara', 'user-assignment-options')).body.ensembles);
      expect(options).toContain('Jugendorchester');
      expect(options).not.toContain('Hauptorchester');
      expect(names((await api('sara', 'ensemble-options')).body.items)).toContain('Hauptorchester');

      expect((await api('sara', `users/${ids.mia}/set-membership`, { ensembleId: ids.youth, roleId: ids.role_musician })).status).toBe(204);
      expect((await api('sara', `users/${ids.mia}/remove-membership`, { ensembleId: ids.youth })).status).toBe(204);
      expect((await api('adam', `users/${ids.sara}/set-membership`, { ensembleId: ids.root, roleId: ids.role_admin })).status).toBe(204);
      expect((await api('adam', `users/${ids.sara}/remove-membership`, { ensembleId: ids.root })).status).toBe(204);
    });

    it('pre-assigns profile voices (S-1)', async () => {
      expect((await api('sara', `users/${ids.mia}/set-voices`, { voiceIds: [ids.tp2, ids.tp1] })).status).toBe(204);
      expect((await api('sara', `users/${ids.mia}/details`)).body.voices.map((v: { id: string }) => v.id)).toEqual([ids.tp2, ids.tp1]);
      expect((await api('sara', `users/${ids.mia}/set-voices`, { voiceIds: [ids.youth] })).body.errors).toEqual([{ path: '/body/voiceIds/0', code: 'unknown_voice' }]);
    });

    it('blocks accounts immediately and protects oneself and the last admin (A-5)', async () => {
      expect((await api('sara', `users/${ids.mia}/block`, {})).status).toBe(204);
      const blocked = await api('mia', 'user-table');
      expect(blocked).toMatchObject({ status: 403, body: { code: 'account-blocked' } });
      expect((await api('sara', `users/${ids.mia}/unblock`, {})).status).toBe(204);
      expect((await api('mia', 'user-table')).body.code).toBe('forbidden');

      expect((await api('sara', `users/${ids.sara}/block`, {})).body.code).toBe('last-admin');
      expect((await api('sara', `users/${ids.adam}/block`, {})).body.code).toBe('last-admin');
      expect((await api('sara', `users/${ids.adam}/details`)).body.canBeDemoted).toBe(false);
    });

    it('lets only the admin flag change the admin flag, never for the last admin (R-6)', async () => {
      expect((await api('adam', `users/${ids.adam}/set-admin`, { isAdmin: false })).body.code).toBe('last-admin');
      expect((await api('adam', `users/${ids.sara}/set-admin`, { isAdmin: true })).status).toBe(204);
      expect((await api('adam', `users/${ids.adam}/set-admin`, { isAdmin: false })).status).toBe(204);
      expect((await api('sara', `users/${ids.adam}/set-admin`, { isAdmin: true })).status).toBe(204);
    });

    it('deletes accounts with their personal data (Datenschutz, F-15)', async () => {
      const b = new LibraryBuilder(testDb.db);
      const gone = await b.user('Gone');
      await b.member(gone, ids.orchestra, ids.role_musician);
      await b.profileVoices(gone, [ids.tp1]);
      await testDb.db.insert(members).values({ id: gone, memberNumber: 'IBAN-1', firstName: 'Gone', lastName: 'Muster', accountUserId: gone, iban: 'DE89370400440532013000' });
      expect((await api('sara', `users/${gone}/delete`, {})).status).toBe(204);
      expect(await testDb.db.select().from(users).where(eq(users.id, gone))).toEqual([]);
      expect(await testDb.db.select().from(memberships).where(eq(memberships.userId, gone))).toEqual([]);
      expect(await testDb.db.select().from(userVoices).where(eq(userVoices.userId, gone))).toEqual([]);
      expect(await testDb.db.select({ account: members.accountUserId, iban: members.iban }).from(members).where(eq(members.id, gone))).toEqual([{ account: null, iban: null }]);
      expect((await api('sara', `users/${ids.sara}/delete`, {})).body.code).toBe('last-admin');
    });

    it('never lets two admins demote each other at the same time (R-6)', async () => {
      const results = await Promise.all([
        api('adam', `users/${ids.sara}/set-admin`, { isAdmin: false }),
        api('sara', `users/${ids.adam}/set-admin`, { isAdmin: false }),
      ]);
      const [won, lost] = results.map((r) => r.status).sort();
      expect(won).toBe(204);
      expect([403, 409]).toContain(lost);
      const admins = await testDb.db.select({ id: users.id }).from(users).where(eq(users.isAdmin, true));
      expect(admins).toHaveLength(1);
      const remaining: Who = admins[0].id === ids.adam ? 'adam' : 'sara';
      const other = remaining === 'adam' ? ids.sara : ids.adam;
      expect((await api(remaining, `users/${other}/set-admin`, { isAdmin: true })).status).toBe(204);
    });
  });

  describe('ensembles (S-2, F-3, N-4, N-8)', () => {
    it('lists the tree in pre-order with depth, default flag and counts; pages by position', async () => {
      const items = (await api('sara', 'ensemble-list')).body.items;
      expect(items.map((e: { name: string; depth: number }) => [e.name, e.depth])).toEqual([
        ['Verein', 0],
        ['Hauptorchester', 1],
        ['Bläserklasse', 2],
        ['Jugendorchester', 1],
      ]);
      expect(items[0]).toMatchObject({ isRoot: true, isDefault: true, parentId: null });
      expect(items[1]).toMatchObject({ memberCount: 2, lineupSize: 0 });
      const first = (await api('sara', 'ensemble-list?limit=3')).body;
      expect(names((await api('sara', `ensemble-list?limit=3&cursor=${first.nextCursor}`)).body.items)).toEqual(['Jugendorchester']);
    });

    it('lists only the ensembles whose members the person may see (R-3, R-4)', async () => {
      const items = (await api('bob', 'ensemble-list')).body.items;
      expect(items.map((e: { name: string; depth: number; parentId: string | null }) => [e.name, e.depth, e.parentId])).toEqual([
        ['Hauptorchester', 0, null],
        ['Bläserklasse', 1, ids.orchestra],
      ]);
    });

    it('creates sub-ensembles, optionally with the template lineup (N-8)', async () => {
      const template = await loadLineupTemplate(lineupTemplateFile());
      const lineupSize = template.instruments.flatMap((i) => i.voices).filter((v) => v.lineup).length;
      const created = await api('sara', 'ensembles/create', { name: 'Big Band', parentId: ids.root });
      expect(created.status).toBe(201);
      ids.bigBand = created.body.id;
      expect((await api('sara', `ensembles/${ids.bigBand}/details`)).body).toMatchObject({ lineupSize, depth: 1, archived: false });
      const bare = await api('sara', 'ensembles/create', { name: 'Kammermusik', parentId: ids.orchestra, applyLineupTemplate: false });
      ids.chamber = bare.body.id;
      expect((await api('sara', `ensembles/${ids.chamber}/lineup`)).body.voices).toEqual([]);
      expect((await api('sara', 'ensembles/create', { name: 'big band', parentId: ids.root })).body.code).toBe('name-taken');
      expect((await api('sara', 'ensembles/create', { name: 'Big Band', parentId: ids.youth, applyLineupTemplate: false })).status).toBe(201);
    });

    it('moves ensembles without cycles; the root stays put (F-3)', async () => {
      expect((await api('adam', `ensembles/${ids.root}/set-parent`, { parentId: ids.youth })).body.code).toBe('root-ensemble');
      expect((await api('adam', `ensembles/${ids.orchestra}/set-parent`, { parentId: ids.windClass })).body.code).toBe('invalid-hierarchy');
      expect((await api('adam', `ensembles/${ids.orchestra}/set-parent`, { parentId: ids.orchestra })).body.code).toBe('invalid-hierarchy');
      expect((await api('adam', `ensembles/${ids.chamber}/set-parent`, { parentId: ids.youth })).status).toBe(204);
      expect((await api('sara', `ensembles/${ids.chamber}/details`)).body.parentId).toBe(ids.youth);
    });

    it('archives only leaves that are not the default ensemble or root (S-2)', async () => {
      expect((await api('sara', `ensembles/${ids.root}/archive`, {})).body.code).toBe('root-ensemble');
      expect((await api('sara', `ensembles/${ids.orchestra}/archive`, {})).body.code).toBe('in-use'); // has windClass
      expect((await api('sara', `ensembles/${ids.chamber}/archive`, {})).status).toBe(204);
      expect(names((await api('sara', 'ensemble-list')).body.items)).not.toContain('Kammermusik');
      expect(names((await api('sara', 'ensemble-list?includeArchived=true')).body.items)).toContain('Kammermusik');
      expect((await api('sara', `users/${ids.mia}/set-membership`, { ensembleId: ids.chamber, roleId: ids.role_musician })).body.errors).toEqual([
        { path: '/body/ensembleId', code: 'archived' },
      ]);
      expect((await api('sara', `ensembles/${ids.chamber}/unarchive`, {})).status).toBe(204);
    });

    it('keeps archived parents closed for new, restored and default ensembles (S-2, A-3)', async () => {
      const parent = (await api('sara', 'ensembles/create', { name: 'Ehemalige', parentId: ids.root, applyLineupTemplate: false })).body.id;
      const child = (await api('sara', 'ensembles/create', { name: 'Alte Herren', parentId: parent, applyLineupTemplate: false })).body.id;
      expect((await api('sara', `ensembles/${child}/archive`, {})).status).toBe(204);
      expect((await api('sara', `ensembles/${parent}/archive`, {})).status).toBe(204);
      expect((await api('sara', `ensembles/${child}/unarchive`, {})).body.code).toBe('conflict');
      expect((await api('sara', 'ensembles/create', { name: 'Neu', parentId: parent, applyLineupTemplate: false })).body.errors).toEqual([
        { path: '/body/parentId', code: 'archived' },
      ]);
      expect((await api('sara', 'config/update-defaults', { defaultEnsembleId: parent, defaultRoleId: null })).body.errors).toEqual([
        { path: '/body/defaultEnsembleId', code: 'archived' },
      ]);
      expect((await api('sara', `ensembles/${parent}/unarchive`, {})).status).toBe(204);
      expect((await api('sara', `ensembles/${child}/unarchive`, {})).status).toBe(204);
    });

    it('serializes concurrent moves so that no cycle can arise (F-3)', async () => {
      const a = (await api('sara', 'ensembles/create', { name: 'Kreis A', parentId: ids.root, applyLineupTemplate: false })).body.id;
      const b = (await api('sara', 'ensembles/create', { name: 'Kreis B', parentId: ids.root, applyLineupTemplate: false })).body.id;
      const results = await Promise.all([api('adam', `ensembles/${a}/set-parent`, { parentId: b }), api('adam', `ensembles/${b}/set-parent`, { parentId: a })]);
      expect(results.map((r) => r.status).sort()).toEqual([204, 409]);
      expect(results.find((r) => r.status === 409)?.body.code).toBe('invalid-hierarchy');
    });

    it('sets the lineup in order with copies and re-applies the template (N-4, N-8, D-9)', async () => {
      const setLineup = (who: Who, voices: unknown[]) => api(who, `ensembles/${ids.orchestra}/set-lineup`, { voices });
      expect(
        (
          await setLineup('sara', [
            { voiceId: ids.tp2, copies: 3 },
            { voiceId: ids.tp1, copies: 1 },
          ])
        ).status,
      ).toBe(204);
      expect((await api('sara', `ensembles/${ids.orchestra}/lineup`)).body.voices).toEqual([
        {
          id: ids.tp2,
          name: 'Trompete 2 in B',
          instrumentId: expect.any(String),
          copies: 3,
        },
        {
          id: ids.tp1,
          name: 'Trompete 1 in B',
          instrumentId: expect.any(String),
          copies: 1,
        },
      ]);
      expect(
        (
          await setLineup('sara', [
            { voiceId: ids.tp1, copies: 1 },
            { voiceId: ids.tp1, copies: 2 },
          ])
        ).body.errors,
      ).toEqual([{ path: '/body/voices/1', code: 'duplicate' }]);
      expect((await setLineup('sara', [{ voiceId: ids.tp1, copies: 0 }])).status).toBe(400);
      expect((await setLineup('sara', [{ voiceId: ids.tp1, copies: 21 }])).status).toBe(400);
      const applied = await api('sara', `ensembles/${ids.orchestra}/apply-lineup-template`, {});
      expect(applied.status).toBe(200);
      expect(applied.body).toMatchObject({ createdInstruments: 0, createdVoices: 0 }); // template voices exist already (Big Band)
      expect((await api('sara', `ensembles/${ids.orchestra}/lineup`)).body.voices).toHaveLength(applied.body.lineupSize);
    });

    it('keeps print rules per ensemble, inherited by sub-ensembles (S-2, D-6, F-3)', async () => {
      expect((await api('sara', `ensembles/${ids.windClass}/print-rules`)).body).toEqual({
        rules: [
          { fromPages: 1, mode: 'simplex', paper: 'a4' },
          { fromPages: 2, mode: 'duplex', paper: 'a4' },
        ],
        own: false,
        inheritedFrom: null,
      });
      const rules = [
        { fromPages: 1, mode: 'simplex' },
        { fromPages: 4, mode: 'duplex' },
      ];
      expect((await api('sara', `ensembles/${ids.orchestra}/set-print-rules`, { rules })).status).toBe(204);
      expect((await api('sara', `ensembles/${ids.orchestra}/print-rules`)).body).toMatchObject({ rules, own: true, inheritedFrom: null });
      expect((await api('sara', `ensembles/${ids.windClass}/print-rules`)).body).toMatchObject({ rules, own: false, inheritedFrom: { id: ids.orchestra } });
      expect((await api('sara', `ensembles/${ids.orchestra}/set-print-rules`, { rules: [{ fromPages: 2, mode: 'duplex' }] })).status).toBe(400);
      expect((await api('sara', `ensembles/${ids.orchestra}/reset-print-rules`, {})).status).toBe(204);
      expect((await api('sara', `ensembles/${ids.orchestra}/print-rules`)).body.own).toBe(false);
    });

    it('renames, also the root (H-4), with unique names among siblings', async () => {
      expect((await api('sara', `ensembles/${ids.root}/rename`, { name: 'Musikzug Beispielstadt' })).status).toBe(204);
      expect((await api('sara', `ensembles/${ids.youth}/rename`, { name: 'Hauptorchester' })).body.code).toBe('name-taken');
    });
  });

  describe('roles (S-3, R-3, R-5, R-7)', () => {
    it('lists default roles with markers and returns the matrix structure', async () => {
      const items = (await api('sara', 'role-list')).body.items;
      expect(names(items)).toEqual(['Kassenprüfer:in', 'Kassierer:in', 'Musiker:in', 'Notenwart:in', 'Vereinsverwaltung', 'Vorstand']);
      const byKey = (key: string) => items.find((item: { defaultKey: string }) => item.defaultKey === key);
      expect(byKey('admin')).toMatchObject({ hasClubPermissions: true, modifiedFromDefault: false, assignmentCount: 1 });
      expect(byKey('musician')).toMatchObject({ hasClubPermissions: false });
      const catalog = (await api('sara', 'permission-catalog')).body;
      expect(catalog.actions).toEqual(['view', 'create', 'edit', 'delete']);
      expect(catalog.modules.map((m: { module: string }) => m.module)).toEqual(['library', 'members', 'accounting', 'system']);
      const rows = catalog.modules.flatMap((m: { rows: { row: string; scope: string; cells: Record<string, string> }[] }) => m.rows);
      expect(rows.find((r: { row: string }) => r.row === 'member-settings')).toEqual({ row: 'member-settings', scope: 'club', cells: { view: 'member.settings-read', edit: 'member.settings' } });
      expect(rows.flatMap((r: { cells: Record<string, string> }) => Object.values(r.cells)).sort()).toEqual([...ALL_PERMISSIONS].sort());
    });

    it('creates, renames and edits roles; detects changes against the defaults', async () => {
      const created = await api('sara', 'roles/create', { name: 'Registerführung', permissions: ['member.view'] });
      expect(created.status).toBe(201);
      ids.customRole = created.body.id;
      expect((await api('sara', 'roles/create', { name: 'registerführung' })).body.code).toBe('name-taken');
      expect((await api('sara', `roles/${ids.customRole}/set-permissions`, { permissions: ['score.view', 'member.view', 'score.view'] })).status).toBe(204);
      expect((await api('sara', `roles/${ids.customRole}/details`)).body).toMatchObject({ defaultKey: null, permissions: ['score.view', 'member.view'] });

      expect((await api('sara', `roles/${ids.role_librarian}/set-permissions`, { permissions: ['score.view'] })).status).toBe(204);
      expect((await api('sara', `roles/${ids.role_librarian}/details`)).body.modifiedFromDefault).toBe(true);
      expect((await api('sara', `roles/${ids.role_librarian}/reset-to-default`, {})).status).toBe(204);
      expect((await api('sara', `roles/${ids.role_librarian}/details`)).body).toMatchObject({ modifiedFromDefault: false, permissions: expect.arrayContaining(['sheet.approve']) });
      expect((await api('sara', `roles/${ids.customRole}/reset-to-default`, {})).body.code).toBe('not-default-role');
    });

    it('refuses deleting the admin role, assigned roles and the default role', async () => {
      expect((await api('sara', `roles/${ids.role_admin}/delete`, {})).body.code).toBe('in-use');
      expect((await api('sara', `roles/${ids.role_musician}/delete`, {})).body.code).toBe('in-use'); // Mia
      expect((await api('sara', `roles/${ids.customRole}/delete`, {})).status).toBe(204);
    });

    it('re-creates deleted default roles and resets the others (R-5)', async () => {
      expect((await api('sara', `roles/${ids.role_librarian}/delete`, {})).status).toBe(204);
      await api('sara', `roles/${ids.role_board}/rename`, { name: 'Vorstandschaft' });
      expect((await api('sara', 'roles/reset-defaults', {})).body).toEqual({ reset: 5, recreated: 1 });
      expect(names((await api('sara', 'role-list')).body.items)).toEqual(['Kassenprüfer:in', 'Kassierer:in', 'Musiker:in', 'Notenwart:in', 'Vereinsverwaltung', 'Vorstand']);
    });
  });

  describe('configuration (S-4, B-1)', () => {
    it('warns while the default role has club permissions (B-1)', async () => {
      const before = (await api('sara', 'config')).body;
      expect(before.defaults).toEqual({ defaultEnsemble: { id: ids.root, name: 'Musikzug Beispielstadt' }, defaultRole: { id: ids.role_admin, name: 'Vereinsverwaltung' } });
      expect(before.warnings).toEqual(['default-role-has-club-permissions']);
      const options = (await api('sara', 'config/default-options')).body;
      expect(options.roles.find((r: { id: string }) => r.id === ids.role_admin).hasClubPermissions).toBe(true);

      expect((await api('sara', 'config/update-defaults', { defaultEnsembleId: ids.orchestra, defaultRoleId: ids.role_musician })).status).toBe(204);
      expect((await api('sara', 'config')).body.warnings).toEqual([]);
      expect((await api('sara', `ensembles/${ids.orchestra}/archive`, {})).body.code).toBe('in-use');
    });

    it('stores club data', async () => {
      expect(
        (
          await api('sara', 'config/update-club', {
            clubName: 'Musikzug Beispielstadt',
            loginBanner: 'Willkommen!',
            loginAutoRedirect: true,
          })
        ).status,
      ).toBe(204);
      expect((await api('sara', 'config/update-club', { clubName: '', loginBanner: null, loginAutoRedirect: false })).status).toBe(400);
      const config = (await api('sara', 'config')).body;
      expect(config.club).toMatchObject({ clubName: 'Musikzug Beispielstadt', loginBanner: 'Willkommen!', loginAutoRedirect: true });
      expect(config).not.toHaveProperty('print');
      expect(config.uploads).toEqual({ defaultImageMode: 'original' });
    });

    it('uploads, replaces and removes the logo; only square images, max. 2 MB', async () => {
      expect((await uploadLogo('sara', PNG)).status).toBe(204);
      const first = (await testDb.db.query.clubSettings.findFirst())?.logoFileKey as string;
      expect(await storage.stat(first)).not.toBeNull();
      expect((await api('sara', 'config')).body.club.logoUrl).toBe('/internal/v1/auth/branding/logo');

      expect((await uploadLogo('sara', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"/>'), 'logo.svg')).status).toBe(204);
      const second = await testDb.db.query.clubSettings.findFirst();
      expect(second?.logoMime).toBe('image/svg+xml');
      expect(await storage.stat(first)).toBeNull();

      expect((await uploadLogo('sara', png(800, 200))).body).toMatchObject({ status: 400, errors: [{ path: '/file', code: 'not_square' }] });
      expect((await testDb.db.query.clubSettings.findFirst())?.logoFileKey).toBe(second?.logoFileKey);
      expect((await uploadLogo('sara', Buffer.from('%PDF-1.7'), 'logo.pdf')).body).toMatchObject({ status: 415, errors: [{ path: '/file', code: 'not_image' }] });
      expect((await uploadLogo('sara', Buffer.concat([PNG, Buffer.alloc(LOGO_MAX_BYTES)]))).status).toBe(413);
      expect((await uploadLogo('mia', PNG)).status).toBe(403);

      expect((await api('sara', 'config/remove-logo', {})).status).toBe(204);
      expect((await api('sara', 'config')).body.club.logoUrl).toBeNull();
      expect(await storage.stat(second?.logoFileKey as string)).toBeNull();
    });
  });

  describe('lineup with print setup', () => {
    it('lets ensemble.print-setup keep the lineup of its own ensemble only (R-3, D-9)', async () => {
      const b = new LibraryBuilder(testDb.db);
      ids.lu = await b.user('Lu');
      await b.member(ids.lu, ids.orchestra, await b.role('Druck & Besetzung', ['score.view', 'ensemble.print-setup']));
      expect(
        (
          await api('lu', `ensembles/${ids.orchestra}/set-lineup`, {
            voices: [{ voiceId: ids.tp1, copies: 2 }],
          })
        ).status,
      ).toBe(204);
      expect((await api('lu', `ensembles/${ids.orchestra}/lineup`)).body.voices).toMatchObject([{ id: ids.tp1, copies: 2 }]);
      expect((await api('lu', `ensembles/${ids.windClass}/lineup`)).status).toBe(200);
      expect((await api('lu', `ensembles/${ids.youth}/lineup`)).status).toBe(404);
      expect((await api('lu', `ensembles/${ids.youth}/set-lineup`, { voices: [] })).status).toBe(404);
      expect((await api('lu', `ensembles/${ids.orchestra}/rename`, { name: 'x' })).status).toBe(403);
    });

    it('applies the template lineup only with voice.create, because it creates voices (R-3, N-8)', async () => {
      const before = (await api('lu', `ensembles/${ids.orchestra}/lineup`)).body.voices;
      const refused = await api('lu', `ensembles/${ids.orchestra}/apply-lineup-template`, {});
      expect(refused.status).toBe(403);
      expect((await api('lu', `ensembles/${ids.orchestra}/lineup`)).body.voices).toEqual(before);
      expect((await api('lu', `ensembles/${ids.youth}/apply-lineup-template`, {})).status).toBe(404);
    });

    it('creates ensembles with the template lineup only with voice.create (N-8)', async () => {
      const b = new LibraryBuilder(testDb.db);
      ids.eli = await b.user('Eli');
      await b.member(ids.eli, ids.orchestra, await b.role('Ensembles anlegen', ['ensemble.view', 'ensemble.create']));
      const refused = await api('eli', 'ensembles/create', { name: 'Vorlage verboten', parentId: ids.root, applyLineupTemplate: true });
      expect(refused.status).toBe(403);
      const bare = await api('eli', 'ensembles/create', { name: 'Ohne Vorlage', parentId: ids.root, applyLineupTemplate: false });
      expect(bare.status).toBe(201);
      expect((await api('eli', `ensembles/${bare.body.id}/lineup`)).body.voices).toEqual([]);
    });
  });

  it('requires the CSRF token for system actions', async () => {
    const headers = await t.loginAs({ userId: ids.sara });
    delete headers[CSRF_HEADER];
    const res = await fetch(`${t.baseUrl}/system/roles/reset-defaults`, { method: 'POST', headers });
    expect(res.status).toBe(403);
  });
});
