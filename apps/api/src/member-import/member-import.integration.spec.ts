import { addDays } from '@vm-web/shared';
import { and, eq, like } from 'drizzle-orm';
import { uuidv7 } from '../common/ids/uuid-v7';
import { todayIn } from '../common/time/today';
import { auditEntries, formBatches, memberRelations, memberFieldValues, clubMembershipMembers, clubMemberships, clubSettings, importRows, importRuns, memberConsents, memberEnsembles, members, memberStatusHistory } from '../db/schema';
import { FormsController } from '../forms/forms.controller';
import { FormsRepository } from '../forms/forms.repository';
import { FormsService } from '../forms/forms.service';
import { LegalService } from '../legal/legal.service';
import { ConsentRepository } from '../members-core/consents/consent.repository';
import { MaintenanceService } from '../maintenance/maintenance.service';
import { FILE_STORAGE } from '../storage/file-storage';
import { LibraryBuilder } from '../testing/library-builder';
import { privacyTestProviders, registerMemberResolver } from '../testing/member-providers';
import { createTestApp, type TestApp } from '../testing/test-app';
import { createTestDatabase, TEST_DATABASE_URL, type TestDatabase } from '../testing/test-database';
import { MemberImportController } from './member-import.controller';
import { MemberImportRepository } from './member-import.repository';
import { consentHeader } from './import-texts';
import { MemberImportService, STALLED_COMMIT_MINUTES } from './member-import.service';

const TIMEZONE = 'Europe/Berlin';
type Who = 'oskar' | 'yuna' | 'wanda' | 'ada' | 'sven' | 'cora';

describe.skipIf(!TEST_DATABASE_URL)('Import von Mitgliedern (TEST_DATABASE_URL)', () => {
  let testDb: TestDatabase;
  let t: TestApp;
  const today = todayIn(TIMEZONE);
  const ens = {} as Record<'root' | 'orchestra' | 'youth', string>;
  const ids = {} as Record<Who, string>;
  let photo = '';
  let existing = '';
  const files = new Map<string, Buffer>();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const api = async (who: Who, path: string, body?: unknown): Promise<{ status: number; body: any; type: string | null }> => {
    const headers: Record<string, string> = await t.loginAs({ userId: ids[who] });
    const init: RequestInit = { headers };
    if (body !== undefined) {
      init.method = 'POST';
      headers['content-type'] = 'application/json';
      init.body = JSON.stringify(body);
    }
    const res = await fetch(`${t.baseUrl}/${path}`, init);
    const type = res.headers.get('content-type');
    if (type?.includes('json')) return { status: res.status, body: await res.json(), type };
    const buffer = await res.arrayBuffer();
    return { status: res.status, body: buffer.byteLength, type };
  };

  const upload = (who: Who, mode: 'create' | 'update', fileName: string, content: string) => {
    const [columns, ...rows] = content.split('\n').map((line) => line.split(';'));
    return api(who, 'member-import/upload', { mode, fileName, columns, rows });
  };

  beforeAll(async () => {
    testDb = await createTestDatabase('member_import');
    const b = new LibraryBuilder(testDb.db);
    ens.root = await b.ensemble('Verein', null);
    ens.orchestra = await b.ensemble('Hauptorchester', ens.root);
    ens.youth = await b.ensemble('Jugendorchester', ens.root);
    await testDb.db.insert(clubSettings).values({ clubName: 'Musikverein Talheim' });
    ids.oskar = await b.user('Oskar');
    ids.yuna = await b.user('Yuna');
    ids.wanda = await b.user('Wanda');
    ids.ada = await b.user('Ada', { isAdmin: true });
    ids.sven = await b.user('Sven');
    ids.cora = await b.user('Cora');
    await b.member(ids.cora, ens.orchestra, await b.role('Nur Anlegen', ['member.create']));
    await b.member(ids.oskar, ens.orchestra, await b.role('Anlegen und Schreiben', ['member.create', 'member.write']));
    await b.member(ids.yuna, ens.orchestra, await b.role('Lesen', ['member.read']));
    await b.member(ids.wanda, ens.youth, await b.role('Schreiben Jugend', ['member.write']));
    await b.member(ids.sven, ens.orchestra, await b.role('Anlegen und Einstellungen', ['member.create', 'member.write', 'member.settings']));
    existing = uuidv7();
    await testDb.db.insert(members).values({ id: existing, memberNumber: 'A-0007', firstName: 'Erna', lastName: 'Bestand', birthDate: '1960-06-06', email: 'erna@example.org', city: 'Talheim' });
    await testDb.db.insert(memberEnsembles).values({ id: uuidv7(), memberId: existing, ensembleId: ens.orchestra, validFrom: '2000-01-01' });
    await testDb.db.insert(memberStatusHistory).values({ id: uuidv7(), memberId: existing, statusKey: 'active', validFrom: '2000-01-01' });

    t = await createTestApp(
      {
        controllers: [MemberImportController, FormsController],
        providers: [...privacyTestProviders(async () => new Response(null, { status: 204 })), MemberImportRepository, MemberImportService, FormsRepository, FormsService],
      },
      {
        database: testDb.db,
        config: { APP_TIMEZONE: TIMEZONE, PUBLIC_BASE_URL: 'https://vm.example.org' },
        providers: [
          { provide: LegalService, useValue: { privacyMarkdown: async () => null } },
          { provide: FILE_STORAGE, useValue: { write: async (k: string, d: Buffer) => (files.set(k, d), { size: d.length }), read: async () => null, stat: async () => null, delete: async (k: string) => void files.delete(k) } },
        ],
      },
    );
    registerMemberResolver(t);
    photo = await t.app.get(ConsentRepository).createType({ name: 'Fotos', effects: ['photo-list'], text: 'Fotos zeigen.', validFrom: '2020-01-01' });
  });

  afterAll(async () => {
    await t?.close();
    await testDb?.close();
  });

  const csv = [
    'Vorname;Nachname;Geburtsdatum;Straße;PLZ;Ort;Status;Ensembles;Einwilligung: Fotos;Einwilligungen vom;Eintritt',
    'Anna;Neu;09.05.1990;Weg 1;74388;Talheim;Aktiv;HO;ja;01.03.2026;01.01.2010',
    'Paul;Fam;1980-01-01;Bergstraße 3;74388;Talheim;Passiv;;;;',
    'Paula;Fam;1982-02-02;Bergstraße 3;74388;Talheim;Passiv;;;;',
    `Kim;Kind;${today.slice(0, 4) === '2026' ? '2016' : '2016'}-01-01;;;;Aktiv;;;;`,
    'Erna;Bestand;06.06.1960;;;;Aktiv;;;;',
    'Anna;Neu;09.05.1990;;;;Aktiv;;;;',
  ].join('\n');

  let runId = '';

  describe('create mode (V-51 to V-54)', () => {
    it('rejects a file without data and checks the right', async () => {
      expect((await upload('oskar', 'create', 'leer.csv', 'Vorname;Nachname\n;')).body.code).toBe('import-invalid-file');
      expect((await upload('yuna', 'create', 'x.csv', 'Vorname\nAnna')).status).toBe(403);
      expect((await upload('wanda', 'create', 'x.csv', 'Vorname\nAnna')).status).toBe(403);
      expect((await upload('cora', 'update', 'x.csv', 'Vorname\nAnna')).status).toBe(403);
      expect((await api('yuna', 'member-import/history')).status).toBe(403);
    });

    it('lets people with member.create alone import a family into one membership', async () => {
      const uploaded = await upload('cora', 'create', 'familie.csv', 'Vorname;Nachname;Geburtsdatum;Straße;PLZ;Ort;Ensembles\nMia;Ring;1980-01-01;Ring 1;74388;Talheim;HO\nMax;Ring;1982-02-02;Ring 1;74388;Talheim;HO');
      const id = uploaded.body.runId;
      const mapping = (await api('cora', `member-import/${id}/mapping`)).body;
      const preview = await api('cora', `member-import/${id}/set-mapping`, {
        columns: mapping.columns.map((c: { index: number; target: string | null }) => ({ index: c.index, target: c.target })),
        valueMapping: { ...mapping.valueMapping, ensembles: { HO: ens.orchestra } },
        saveMapping: false,
      });
      await api('cora', `member-import/${id}/accept-family`, { familyKey: preview.body.families[0].key, accept: true });
      const committed = await api('cora', `member-import/${id}/commit`, {});
      expect(committed.body).toMatchObject({ created: 2 });
      expect((await api('cora', `member-import/${id}/rollback`, {})).status).toBe(204);
    });

    it('takes defaults and a guardian from the file, whatever the order of the rows (V-3, V-53)', async () => {
      const uploaded = await upload('cora', 'create', 'kind.csv', 'Vorname;Nachname;Geburtsdatum;Straße;PLZ;Ort\nKai;Bach;2016-01-01;Tal 1;74388;Talheim\nRia;Bach;1986-01-01;Tal 1;74388;Talheim');
      const id = uploaded.body.runId;
      const mapping = (await api('cora', `member-import/${id}/mapping`)).body;
      expect(mapping).toMatchObject({ state: 'uploaded', defaultStatus: { key: 'active' } });
      const defaults = { modelKey: 'active', ensembleIds: [ens.orchestra], statusKey: 'passive', entryDate: '2020-01-01' };
      expect((await api('cora', `member-import/${id}/set-defaults`, defaults)).status).toBe(409);
      const preview = (await api('cora', `member-import/${id}/set-mapping`, { columns: mapping.columns.map((c: { index: number; target: string | null }) => ({ index: c.index, target: c.target })), valueMapping: {}, saveMapping: false })).body;
      expect(preview.gaps).toEqual({ membership: 2, ensemble: 2, entryDate: 2, status: 2 });
      expect(preview.defaultOptions.models.map((m: { value: string }) => m.value)).not.toContain('family');
      const [child, adult] = preview.rows;
      expect(preview.guardians).toEqual([{ childRowId: child.id, childName: 'Kai Bach', candidates: [{ rowId: adult.id, name: 'Ria Bach', accepted: false }] }]);

      const invalid = await api('cora', `member-import/${id}/set-defaults`, { modelKey: 'family', ensembleIds: [ens.youth], statusKey: 'exited', entryDate: addDays(today, 1) });
      expect(invalid.body.errors.map((e: { path: string }) => e.path)).toEqual(['/body/modelKey', '/body/statusKey', '/body/ensembleIds', '/body/entryDate']);
      expect((await api('sven', `member-import/${id}/set-defaults`, defaults)).status).toBe(404);
      expect((await api('sven', `member-import/${id}/accept-guardian`, { childRowId: child.id, guardianRowId: adult.id, accept: true })).status).toBe(404);
      expect((await api('cora', `member-import/${id}/accept-guardian`, { childRowId: adult.id, guardianRowId: child.id, accept: true })).status).toBe(400);
      expect((await api('cora', `member-import/${id}/set-defaults`, defaults)).body.gaps).toEqual({ membership: 0, ensemble: 0, entryDate: 0, status: 0 });
      expect((await api('cora', `member-import/${id}/accept-guardian`, { childRowId: child.id, guardianRowId: adult.id, accept: true })).body.guardians[0].candidates[0].accepted).toBe(true);

      expect((await api('cora', `member-import/${id}/commit`, {})).body).toMatchObject({ created: 2 });
      const created = await testDb.db.select().from(members).where(eq(members.origin, `import:${id}`));
      const ria = created.find((m) => m.firstName === 'Ria')?.id as string;
      const kai = created.find((m) => m.firstName === 'Kai')?.id as string;
      expect((await testDb.db.select().from(memberRelations).where(eq(memberRelations.memberId, kai))).map((g) => g.guardianMemberId)).toEqual([ria]);
      expect(created.map((m) => m.entryDate)).toEqual(['2020-01-01', '2020-01-01']);
      expect((await testDb.db.select().from(memberStatusHistory).where(eq(memberStatusHistory.memberId, kai)))[0]).toMatchObject({ statusKey: 'passive', validFrom: '2020-01-01' });

      const other = uuidv7();
      await testDb.db.insert(members).values({ id: other, memberNumber: 'F-900', firstName: 'Tim', lastName: 'Fremd' });
      const link = uuidv7();
      await testDb.db.insert(memberRelations).values({ id: link, memberId: other, guardianMemberId: ria });
      await testDb.db.update(memberEnsembles).set({ ensembleId: ens.youth }).where(eq(memberEnsembles.memberId, ria));
      expect((await api('cora', `member-import/${id}/rollback-blockers`)).body).toEqual({ items: [], hiddenCount: 1 });
      expect((await api('ada', `member-import/${id}/rollback-blockers`)).body.items).toMatchObject([{ memberId: ria, reason: 'guardian' }]);
      expect((await api('cora', `member-import/${id}/rollback`, {})).status).toBe(409);
      await testDb.db.delete(members).where(eq(members.id, other));
      expect((await api('cora', `member-import/${id}/rollback`, {})).status).toBe(204);
      expect((await api('cora', `member-import/${id}/result`)).body.state).toBe('rolled-back');
    });

    it('uploads, suggests the mapping and value mapping', async () => {
      const uploaded = await upload('oskar', 'create', 'mitglieder.csv', csv);
      expect(uploaded.body).toMatchObject({ rowCount: 6, columns: expect.arrayContaining(['Vorname', 'Einwilligung: Fotos']) });
      runId = uploaded.body.runId;
      expect((await api('wanda', `member-import/${runId}/mapping`)).status).toBe(404);
      const mapping = await api('oskar', `member-import/${runId}/mapping`);
      expect(mapping.body.columns.map((c: { target: string | null }) => c.target)).toEqual(['firstName', 'lastName', 'birthDate', 'street', 'postalCode', 'city', 'status', 'ensembles', `consent:${photo}`, 'consentDate', 'entryDate']);
      expect(mapping.body.valueMapping).toMatchObject({ status: { Aktiv: 'active', Passiv: 'passive' }, ensembles: { HO: null }, consent: { ja: 'yes' } });
      expect(mapping.body.values.ensembles).toEqual([{ value: ens.orchestra, label: 'Hauptorchester' }]);
    });

    it('suggests each field for one column only and tells phone from mobile', async () => {
      const uploaded = await upload('oskar', 'create', 'telefon.csv', 'Vorname;Nachname;Telefon;Tel;Handy\nAnna;Neu;0931 1;0931 2;0170 1');
      const mapping = await api('oskar', `member-import/${uploaded.body.runId}/mapping`);
      expect(mapping.body.columns.map((c: { target: string | null }) => c.target)).toEqual(['firstName', 'lastName', 'phone', null, 'mobile']);
    });

    it('validates rows and shows duplicates and families', async () => {
      const mapping = await api('oskar', `member-import/${runId}/mapping`);
      const preview = await api('oskar', `member-import/${runId}/set-mapping`, {
        columns: mapping.body.columns.map((c: { index: number; target: string | null }) => ({ index: c.index, target: c.target })),
        valueMapping: { ...mapping.body.valueMapping, ensembles: { HO: ens.orchestra } },
        saveMapping: true,
      });
      expect(preview.body.counts).toMatchObject({ ok: 4, error: 1, duplicate: 1, families: 1 });
      const byName = (name: string) => preview.body.rows.filter((r: { name: string }) => r.name === name);
      expect(byName('Kim Kind')[0]).toMatchObject({ state: 'ok', errors: [] });
      expect(byName('Kim Kind')[0].warnings).toEqual(expect.arrayContaining([{ field: 'guardianLastName', code: 'guardian_missing' }, { field: 'street', code: 'missing' }]));
      expect(byName('Anna Neu')[0].warnings).toEqual([]);
      expect(byName('Erna Bestand')[0]).toMatchObject({ state: 'duplicate', duplicateOf: { memberNumber: 'A-0007' } });
      expect(byName('Anna Neu')[1].errors).toEqual([{ field: 'person', code: 'duplicate_in_file', otherRow: 2 }]);
      expect(preview.body.families).toEqual([{ key: 'bergstraße 3|74388|talheim', kind: 'family', address: 'Bergstraße 3, 74388 Talheim', names: ['Paul Fam', 'Paula Fam'], accepted: false }]);
      expect(preview.body.familyModel).toMatchObject({ key: 'family' });
      expect((await api('oskar', `member-import/${runId}/commit`, {})).body.code).toBe('import-not-ready');
    });

    it('resolves rows, accepts the family and commits', async () => {
      const kim = (await api('oskar', `member-import/${runId}/preview`)).body.rows.find((r: { name: string }) => r.name === 'Kim Kind');
      const dup = (await api('oskar', `member-import/${runId}/preview?filter=error`)).body.rows.find((r: { name: string; errors: unknown[] }) => r.name === 'Anna Neu');
      await api('oskar', `member-import/${runId}/resolve-row`, { action: 'edit', rowId: kim.id, values: { guardianLastName: 'Kind' } });
      const afterEdit = await api('oskar', `member-import/${runId}/preview`);
      expect(afterEdit.body.rows.find((r: { name: string }) => r.name === 'Kim Kind').values.guardianLastName).toBe('Kind');
      await api('oskar', `member-import/${runId}/resolve-row`, { action: 'skip', rowId: dup.id });
      const erna = (await api('oskar', `member-import/${runId}/preview?filter=duplicate`)).body.rows[0];
      await api('oskar', `member-import/${runId}/resolve-row`, { action: 'skip', rowId: erna.id });
      expect((await api('oskar', `member-import/${runId}/accept-family`, { familyKey: 'bergstraße 3|74388|talheim', accept: true })).body.families[0].accepted).toBe(true);
    });

    it('warns about a guardian without first name instead of blocking the row', async () => {
      const preview = await api('oskar', `member-import/${runId}/preview`);
      const kim = preview.body.rows.find((r: { name: string }) => r.name === 'Kim Kind');
      expect(kim).toMatchObject({ state: 'ok', errors: [] });
      expect(kim.warnings).toEqual(expect.arrayContaining([{ field: 'guardianLastName', code: 'guardian_incomplete' }, { field: 'guardianLastName', code: 'guardian_missing' }]));
    });

    it('creates the members with import origin, consents and the family membership', async () => {
      const committed = await api('oskar', `member-import/${runId}/commit`, {});
      expect(committed.body).toMatchObject({ created: 4, updated: 0, skipped: 2 });
      const created = await testDb.db.select().from(members).where(like(members.origin, `import:${runId}`));
      expect(created.map((m) => m.firstName).sort()).toEqual(['Anna', 'Kim', 'Paul', 'Paula']);
      const anna = created.find((m) => m.firstName === 'Anna');
      expect(anna?.entryDate).toBe('2010-01-01');
      const [status] = await testDb.db.select().from(memberStatusHistory).where(eq(memberStatusHistory.memberId, anna?.id as string));
      expect(status).toMatchObject({ statusKey: 'active', validFrom: '2010-01-01' });
      const [consent] = await testDb.db.select().from(memberConsents).where(eq(memberConsents.memberId, anna?.id as string));
      expect(consent).toMatchObject({ form: 'import', decision: 'granted', decidedOn: '2026-03-01' });
      const family = await testDb.db.select().from(clubMembershipMembers).where(like(clubMembershipMembers.memberId, '%'));
      const paul = created.find((m) => m.firstName === 'Paul')?.id;
      const paula = created.find((m) => m.firstName === 'Paula')?.id;
      expect(family.find((f) => f.memberId === paul)?.membershipId).toBe(family.find((f) => f.memberId === paula)?.membershipId);
      expect((await api('oskar', `member-import/${runId}/commit`, {})).status).toBe(409);
      const audit = await testDb.db.select().from(auditEntries).where(eq(auditEntries.block, 'member-import'));
      expect(audit.some((a) => a.memberId === anna?.id)).toBe(true);
    });

    it('issues the series PDF for the imported members (V-55)', async () => {
      const issued = await api('oskar', 'forms/issue-batch', { kind: 'import', importRunId: runId });
      expect(issued.body.count).toBe(4);
      const result = await api('oskar', `member-import/${runId}/result`);
      expect(result.body).toMatchObject({ state: 'committed', counts: { created: 4, updated: 0, skipped: 2 }, rollback: { state: 'possible', blockedCount: 0 }, batch: { id: issued.body.batchId, pdfAvailable: true } });
      await testDb.db.update(formBatches).set({ pdfKey: null }).where(eq(formBatches.id, issued.body.batchId));
      expect((await api('oskar', `member-import/${runId}/result`)).body.batch.pdfAvailable).toBe(false);
      expect((await api('sven', `member-import/${runId}/result`)).status).toBe(404);
      expect((await api('sven', `member-import/${runId}/rollback-blockers`)).status).toBe(404);
    });

    it('rolls back only while nobody edited the members', async () => {
      const history = await api('oskar', 'member-import/history');
      expect(history.body.items.find((r: { id: string }) => r.id === runId)).toMatchObject({ state: 'committed', rollback: { state: 'possible' }, counts: { created: 4 } });
      const anna = (await testDb.db.select().from(members).where(like(members.origin, `import:${runId}`))).find((m) => m.firstName === 'Anna');
      const edit = uuidv7();
      await testDb.db.insert(auditEntries).values({ id: edit, at: new Date(Date.now() + 1000), kind: 'change', userId: ids.oskar, userName: 'Oskar', memberId: anna?.id as string, block: 'master-data', field: 'city', oldValue: 'a', newValue: 'b' });
      const blocked = await api('oskar', `member-import/${runId}/rollback`, {});
      expect(blocked.body).toMatchObject({ code: 'import-rollback-blocked', errors: [{ path: `/members/${anna?.id}`, code: 'edited' }] });
      const item = async () => (await api('oskar', 'member-import/history')).body.items.find((r: { id: string }) => r.id === runId);
      expect((await item()).rollback).toMatchObject({ state: 'edited', blockedCount: 1 });
      expect((await api('ada', `member-import/${runId}/rollback-blockers`)).body).toEqual({ items: [{ memberId: anna?.id, name: 'Anna Neu', memberNumber: anna?.memberNumber, reason: 'edited' }], hiddenCount: 0 });
      expect((await testDb.db.select().from(members).where(like(members.origin, `import:${runId}`)))).toHaveLength(4);
      await testDb.db.delete(auditEntries).where(eq(auditEntries.id, edit));
      const { rollbackUntil } = (await testDb.db.select().from(importRuns).where(eq(importRuns.id, runId)))[0];
      await testDb.db.update(importRuns).set({ rollbackUntil: new Date(Date.now() - 1000) }).where(eq(importRuns.id, runId));
      expect((await item()).rollback.state).toBe('expired');
      expect((await api('oskar', `member-import/${runId}/rollback`, {})).body.code).toBe('import-rollback-expired');
      await testDb.db.update(importRuns).set({ rollbackUntil }).where(eq(importRuns.id, runId));
      expect((await api('oskar', `member-import/${runId}/rollback`, {})).status).toBe(204);
      expect(await testDb.db.select().from(members).where(like(members.origin, `import:${runId}`))).toEqual([]);
      const memberships = await testDb.db.select().from(clubMemberships);
      expect(memberships).toEqual([]);
      expect((await api('oskar', 'member-import/history')).body.items.find((r: { id: string }) => r.id === runId)).toMatchObject({ state: 'rolled-back', rollback: { state: 'none' } });
    });

    it('remembers the mapping for the next import', async () => {
      const second = await upload('oskar', 'create', 'neu.csv', 'VORNAME;nachname;Ensembles\nX;Y;HO');
      const mapping = await api('oskar', `member-import/${second.body.runId}/mapping`);
      expect(mapping.body.columns.map((c: { target: string | null }) => c.target)).toEqual(['firstName', 'lastName', 'ensembles']);
      expect(mapping.body.valueMapping.ensembles).toEqual({ HO: ens.orchestra });
    });
  });

  describe('update mode (V-53)', () => {
    it('matches by member number, changes only mapped columns and rolls back', async () => {
      const uploaded = await upload('oskar', 'update', 'nachtrag.csv', 'Mitgliedsnummer;E-Mail;Ort\nA-0007;erna@neu.example.org;Talheim\nX-1;x@example.org;');
      const run = uploaded.body.runId;
      const mapping = await api('oskar', `member-import/${run}/mapping`);
      expect(mapping.body.columns.map((c: { target: string | null }) => c.target)).toEqual(['memberNumber', 'email', 'city']);
      const preview = await api('oskar', `member-import/${run}/set-mapping`, { columns: mapping.body.columns.map((c: { index: number; target: string | null }) => ({ index: c.index, target: c.target })), valueMapping: {}, saveMapping: false });
      expect(preview.body.counts).toMatchObject({ ok: 1, unmatched: 1 });
      expect(preview.body.rows[0]).toMatchObject({ matched: { memberNumber: 'A-0007' }, changes: [{ field: 'email', before: 'erna@example.org', after: 'erna@neu.example.org' }] });
      expect((await api('oskar', `member-import/${run}/commit`, {})).body).toMatchObject({ updated: 1, skipped: 1 });
      expect((await testDb.db.select().from(members).where(eq(members.id, existing)))[0].email).toBe('erna@neu.example.org');
      expect((await api('oskar', `member-import/${run}/rollback`, {})).status).toBe(204);
      expect((await testDb.db.select().from(members).where(eq(members.id, existing)))[0].email).toBe('erna@example.org');
    });

    it('removes the consents of an update run on rollback (V-54)', async () => {
      const header = `Mitgliedsnummer;${consentHeader('Fotos')};Einwilligungen vom`;
      const uploaded = await upload('oskar', 'update', 'fotos.csv', `${header}\nA-0007;ja;01.02.2026`);
      const run = uploaded.body.runId;
      const mapping = await api('oskar', `member-import/${run}/mapping`);
      await api('oskar', `member-import/${run}/set-mapping`, { columns: mapping.body.columns.map((c: { index: number; target: string | null }) => ({ index: c.index, target: c.target })), valueMapping: { consent: { ja: 'yes' } }, saveMapping: false });
      expect((await api('oskar', `member-import/${run}/commit`, {})).body).toMatchObject({ updated: 1 });
      expect(await testDb.db.select().from(memberConsents).where(and(eq(memberConsents.memberId, existing), eq(memberConsents.form, 'import')))).toHaveLength(1);
      expect((await api('oskar', `member-import/${run}/rollback`, {})).status).toBe(204);
      expect(await testDb.db.select().from(memberConsents).where(and(eq(memberConsents.memberId, existing), eq(memberConsents.form, 'import')))).toEqual([]);
    });

    it('needs a key column to find members', async () => {
      const uploaded = await upload('oskar', 'update', 'x.csv', 'E-Mail\nx@example.org');
      const result = await api('oskar', `member-import/${uploaded.body.runId}/set-mapping`, { columns: [{ index: 0, target: 'email' }], valueMapping: {}, saveMapping: false });
      expect(result.body.errors).toEqual([{ path: '/body/columns', code: 'missing_match' }]);
    });

    it('blocks the rollback after a change without log entry and releases a stalled commit', async () => {
      const uploaded = await upload('oskar', 'update', 'ort.csv', 'Mitgliedsnummer;Ort\nA-0007;Heilbronn');
      const run = uploaded.body.runId;
      await api('oskar', `member-import/${run}/set-mapping`, { columns: [{ index: 0, target: 'memberNumber' }, { index: 1, target: 'city' }], valueMapping: {}, saveMapping: false });
      expect((await api('oskar', `member-import/${run}/commit`, {})).body).toMatchObject({ updated: 1 });
      await testDb.db.update(members).set({ updatedAt: new Date(Date.now() + 60_000) }).where(eq(members.id, existing));
      expect((await api('oskar', `member-import/${run}/rollback`, {})).body).toMatchObject({ code: 'import-rollback-blocked', errors: [{ path: `/members/${existing}`, code: 'edited' }] });

      await testDb.db.update(importRuns).set({ state: 'committing', committedAt: new Date(Date.now() - (STALLED_COMMIT_MINUTES + 1) * 60_000) }).where(eq(importRuns.id, run));
      expect((await api('oskar', `member-import/${run}/preview`)).body).toMatchObject({ state: 'validated' });
      expect((await testDb.db.select().from(members).where(eq(members.id, existing)))[0].city).toBe('Talheim');
      expect((await testDb.db.select().from(importRows).where(eq(importRows.runId, run))).map((r) => r.memberId)).toEqual([null]);
      expect((await api('oskar', `member-import/${run}/commit`, {})).body).toMatchObject({ updated: 1 });
    });

    it('removes members of a stalled create run in the daily job', async () => {
      const uploaded = await upload('oskar', 'create', 'haengt.csv', 'Vorname;Nachname;Ensembles\nHanna;Haengt;HO');
      const run = uploaded.body.runId;
      await api('oskar', `member-import/${run}/set-mapping`, { columns: [{ index: 0, target: 'firstName' }, { index: 1, target: 'lastName' }, { index: 2, target: 'ensembles' }], valueMapping: { ensembles: { HO: ens.orchestra } }, saveMapping: false });
      expect((await api('oskar', `member-import/${run}/commit`, {})).body).toMatchObject({ created: 1 });
      await testDb.db.update(importRuns).set({ state: 'committing', committedAt: new Date(Date.now() - (STALLED_COMMIT_MINUTES + 1) * 60_000) }).where(eq(importRuns.id, run));
      expect((await t.app.get(MaintenanceService).run(today)).results['stalledImportsReleased']).toBe(1);
      expect(await testDb.db.select().from(members).where(eq(members.origin, `import:${run}`))).toEqual([]);
      expect((await api('oskar', 'member-import/history')).body.items.find((i: { id: string }) => i.id === run)).toMatchObject({ state: 'validated' });
    });
  });

  describe('custom fields (V-2, V-52)', () => {
    let run = '';
    let size = '';
    let note = '';
    const file = ['Mitgliedsnummer;Vorname;Nachname;Größe;Bemerkung;Leer', 'F-1;Gerd;Groß;L;Notenwart seit 1990;', 'F-2;Klara;Klein;m;;', 'F-3;Mia;Mittel;M;;', 'F-4;Lars;Lang;L;;'].join('\n');

    it('suggests a type and lets only settings managers create fields from the mapping', async () => {
      run = (await upload('sven', 'create', 'altsystem.csv', file)).body.runId;
      const mapping = await api('sven', `member-import/${run}/mapping`);
      expect(mapping.body.canCreateFields).toBe(true);
      expect(mapping.body.columns.map((c: { suggestedType: string }) => c.suggestedType)).toEqual(['text', 'text', 'text', 'select', 'text', 'text']);
      expect(mapping.body.columns.find((c: { header: string }) => c.header === 'Größe').target).toBeNull();
      const other = (await upload('oskar', 'create', 'x.csv', file)).body.runId;
      expect((await api('oskar', `member-import/${other}/mapping`)).body.canCreateFields).toBe(false);
      expect((await api('oskar', `member-import/${other}/create-fields`, { fields: [{ index: 3, name: 'Größe', type: 'select', purpose: 'Bestellung der Vereinskleidung' }] })).status).toBe(403);
    });

    it('creates fields with options from the column and maps them', async () => {
      const bad = await api('sven', `member-import/${run}/create-fields`, { fields: [{ index: 3, name: 'Größe', type: 'select', purpose: 'Bestellung der Vereinskleidung' }, { index: 4, name: 'größe', type: 'text', purpose: 'Bemerkungen aus dem Altsystem' }] });
      expect(bad.body.errors).toEqual([{ path: '/body/fields/1/name', code: 'name_taken' }]);
      const created = await api('sven', `member-import/${run}/create-fields`, { fields: [{ index: 3, name: 'Größe', type: 'select', purpose: 'Bestellung der Vereinskleidung' }, { index: 4, name: 'Bemerkung', type: 'text', purpose: 'Bemerkungen aus dem Altsystem' }] });
      expect(created.status).toBe(200);
      [size, note] = created.body.created.map((c: { target: string }) => c.target.slice('field:'.length));
      const options = created.body.mapping.values.fields[`field:${size}`];
      expect(options.map((o: { label: string }) => o.label)).toEqual(['L', 'm']);
      expect(created.body.created[0].valueMapping).toEqual({ L: options[0].value, m: options[1].value, M: options[1].value });
      expect(created.body.mapping.targets).toEqual(expect.arrayContaining([{ key: `field:${size}`, kind: 'custom', required: false, label: 'Größe', fieldType: 'select' }]));
      const log = await testDb.db.select().from(auditEntries).where(eq(auditEntries.block, 'member-fields'));
      expect(log.map((e) => e.field)).toEqual(expect.arrayContaining(['Größe.purpose', 'Bemerkung.type']));

      const preview = await api('sven', `member-import/${run}/set-mapping`, {
        columns: [
          { index: 0, target: 'memberNumber' },
          { index: 1, target: 'firstName' },
          { index: 2, target: 'lastName' },
          { index: 3, target: `field:${size}` },
          { index: 4, target: `field:${note}` },
          { index: 5, target: null },
        ],
        valueMapping: { [`field:${size}`]: created.body.created[0].valueMapping },
        saveMapping: true,
      });
      expect(preview.body.counts).toMatchObject({ ok: 4, error: 0 });
      expect((await api('sven', `member-import/${run}/commit`, {})).body).toMatchObject({ created: 4 });
      const gerd = (await testDb.db.select().from(members).where(eq(members.memberNumber, 'F-1')))[0];
      const values = await testDb.db.select().from(memberFieldValues).where(eq(memberFieldValues.memberId, gerd.id));
      expect(Object.fromEntries(values.map((v) => [v.fieldId, v.value]))).toEqual({ [size]: options[0].value, [note]: 'Notenwart seit 1990' });
    });

    it('updates field values and restores them on rollback', async () => {
      const update = (await upload('sven', 'update', 'nachtrag.csv', 'Mitgliedsnummer;Größe;Bemerkung\nF-1;XL;\nF-2;L;neu')).body.runId;
      const mapping = await api('sven', `member-import/${update}/mapping`);
      expect(mapping.body.columns.map((c: { target: string | null }) => c.target)).toEqual(['memberNumber', `field:${size}`, `field:${note}`]);
      expect(mapping.body.valueMapping[`field:${size}`]).toMatchObject({ XL: null });
      const wrong = await api('sven', `member-import/${update}/set-mapping`, { columns: mapping.body.columns.map((c: { index: number; target: string | null }) => ({ index: c.index, target: c.target })), valueMapping: {}, saveMapping: false });
      expect(wrong.body.rows[0].errors).toEqual([{ field: `field:${size}`, code: 'unknown_value' }]);
      const preview = await api('sven', `member-import/${update}/set-mapping`, { columns: mapping.body.columns.map((c: { index: number; target: string | null }) => ({ index: c.index, target: c.target })), valueMapping: mapping.body.valueMapping, saveMapping: false });
      expect(preview.body.rows.map((r: { changes: unknown[] }) => r.changes)).toEqual([
        [{ field: `field:${size}`, before: 'L', after: null }, { field: `field:${note}`, before: 'Notenwart seit 1990', after: null }],
        [{ field: `field:${size}`, before: 'm', after: 'L' }, { field: `field:${note}`, before: null, after: 'neu' }],
      ]);
      expect((await api('sven', `member-import/${update}/commit`, {})).body).toMatchObject({ updated: 2 });
      const klara = (await testDb.db.select().from(members).where(eq(members.memberNumber, 'F-2')))[0];
      const valuesOf = async () => Object.fromEntries((await testDb.db.select().from(memberFieldValues).where(eq(memberFieldValues.memberId, klara.id))).map((v) => [v.fieldId, v.value]));
      expect(await valuesOf()).toMatchObject({ [note]: 'neu' });
      expect((await api('sven', `member-import/${update}/rollback`, {})).status).toBe(204);
      const restored = await valuesOf();
      expect(Object.keys(restored)).toEqual([size]);
    });
  });
});
