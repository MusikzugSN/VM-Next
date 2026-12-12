import { asc, eq } from 'drizzle-orm';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LibraryBuilder } from '../testing/library-builder';
import { createTestDatabase, TEST_DATABASE_URL, type TestDatabase } from '../testing/test-database';
import { rolePermissions } from './schema';

const MIGRATIONS = ['0016_merge_member_mail_permission', '0017_member_permissions', '0018_grant_split_member_permissions'];

describe.skipIf(!TEST_DATABASE_URL)('migration of the member permissions (R-3, TEST_DATABASE_URL)', () => {
  let testDb: TestDatabase;

  beforeAll(async () => {
    testDb = await createTestDatabase('split_permissions');
  });

  afterAll(() => testDb?.close());

  it('keeps what existing roles could do before', async () => {
    const b = new LibraryBuilder(testDb.db);
    const roles = { writer: await b.role('Schreiben', []), deleter: await b.role('Löschen', []), mailer: await b.role('Versand', []), board: await b.role('Vorstand', []), reader: await b.role('Lesen', []) };
    const dropCheck = readFileSync(join(__dirname, '../../drizzle/0017_member_permissions.sql'), 'utf8').split('--> statement-breakpoint')[0];
    await testDb.pool.query(dropCheck);
    const before: [string, string][] = [
      [roles.writer, 'member.write'],
      [roles.deleter, 'member.delete'],
      [roles.mailer, 'member.mail'],
      [roles.board, 'member.mail'],
      [roles.board, 'member.reports'],
      [roles.board, 'member.criminal-record'],
      [roles.board, 'member.settings'],
      [roles.reader, 'member.read'],
    ];
    await testDb.pool.query('insert into role_permissions (role_id, permission) values ?', [before]);
    await testDb.pool.query("alter table role_permissions add constraint role_permissions_known_check check (permission <> '')");

    for (const name of MIGRATIONS)
      for (const statement of readFileSync(join(__dirname, `../../drizzle/${name}.sql`), 'utf8').split('--> statement-breakpoint')) await testDb.pool.query(statement);

    const of = async (roleId: string) => (await testDb.db.select().from(rolePermissions).where(eq(rolePermissions.roleId, roleId)).orderBy(asc(rolePermissions.permission))).map((r) => r.permission);
    expect(await of(roles.writer)).toEqual(['member.create', 'member.write']);
    expect(await of(roles.deleter)).toEqual(['member.create', 'member.delete']);
    expect(await of(roles.mailer)).toEqual(['member.reports']);
    expect(await of(roles.board)).toEqual(['member.criminal-record', 'member.criminal-record-read', 'member.reports', 'member.settings', 'member.settings-read']);
    expect(await of(roles.reader)).toEqual(['member.read']);
  });
});
