import { addDays } from '@vm-web/shared';
import { eq, sql } from 'drizzle-orm';
import { Readable } from 'node:stream';
import { uuidv7 } from '../common/ids/uuid-v7';
import { todayIn } from '../common/time/today';
import { auditEntries, clubSettings, consentForms, memberConsents, memberEnsembles, members, memberStatusHistory } from '../db/schema';
import { LegalService } from '../legal/legal.service';
import { ConsentRepository } from '../members-core/consents/consent.repository';
import { MaintenanceService } from '../maintenance/maintenance.service';
import { FILE_STORAGE, type IFileStorage } from '../storage/file-storage';
import { LibraryBuilder } from '../testing/library-builder';
import { privacyTestProviders, registerMemberResolver } from '../testing/member-providers';
import { createTestApp, type TestApp } from '../testing/test-app';
import { createTestDatabase, TEST_DATABASE_URL, type TestDatabase } from '../testing/test-database';
import { ConsentCodeController } from './consent-code.controller';
import { CODE_MISS_LIMIT, ConsentCodeService } from './consent-code.service';
import { CACHE_SERVICE, type ICacheService } from '../cache/cache.service';
import { ChecksRepository } from '../checks/checks.repository';
import { FormsController } from './forms.controller';
import { FormsRepository } from './forms.repository';
import { FormsService } from './forms.service';

const codes: string[] = [];
vi.mock('./form-codes', async (importOriginal) => {
  const original = await importOriginal<typeof import('./form-codes')>();
  return {
    ...original,
    newFormCode: () => {
      const code = original.newFormCode();
      codes.push(code);
      return code;
    },
  };
});

const TIMEZONE = 'Europe/Berlin';
type Who = 'oskar' | 'yuna' | 'wanda' | 'ada' | 'anna' | 'nobody';

class MemoryStorage implements IFileStorage {
  readonly files = new Map<string, Buffer>();
  async write(key: string, data: Buffer | Readable) {
    const buffer = Buffer.isBuffer(data) ? data : Buffer.concat(await data.toArray());
    this.files.set(key, buffer);
    return { size: buffer.length };
  }
  async read(key: string) {
    const file = this.files.get(key);
    if (!file) throw new Error('missing');
    return Readable.from(file);
  }
  async stat(key: string) {
    const file = this.files.get(key);
    return file ? { size: file.length } : null;
  }
  async delete(key: string) {
    this.files.delete(key);
  }
}

describe.skipIf(!TEST_DATABASE_URL)('Formulare und Formular-Code (TEST_DATABASE_URL)', () => {
  let testDb: TestDatabase;
  let t: TestApp;
  const storage = new MemoryStorage();
  const legal = { privacyMarkdown: vi.fn(async (): Promise<string | null> => null) };
  const today = todayIn(TIMEZONE);
  const ens = {} as Record<'root' | 'orchestra' | 'youth', string>;
  const ids = {} as Record<Who, string>;
  const m = {} as Record<'anna' | 'kim' | 'bert', string>;
  const types = {} as Record<'photo' | 'access', string>;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const api = async (who: Who | null, path: string, body?: unknown, options: { csrf?: boolean } = {}): Promise<{ status: number; body: any; type: string | null }> => {
    const headers: Record<string, string> = who ? await t.loginAs({ userId: ids[who] }) : {};
    if (options.csrf === false) for (const key of Object.keys(headers)) if (key !== 'cookie') delete headers[key];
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

  const insertMember = async (name: string, ensembleId: string, birthDate: string, extra: Partial<typeof members.$inferInsert> = {}) => {
    const id = uuidv7();
    await testDb.db.insert(members).values({ id, memberNumber: `F-${name}`, firstName: name, lastName: 'Formular', birthDate, ...extra });
    await testDb.db.insert(memberEnsembles).values({ id: uuidv7(), memberId: id, ensembleId, validFrom: '2000-01-01' });
    await testDb.db.insert(memberStatusHistory).values({ id: uuidv7(), memberId: id, statusKey: 'active', validFrom: '2000-01-01' });
    return id;
  };

  beforeAll(async () => {
    testDb = await createTestDatabase('forms');
    const b = new LibraryBuilder(testDb.db);
    ens.root = await b.ensemble('Verein', null);
    ens.orchestra = await b.ensemble('Hauptorchester', ens.root);
    ens.youth = await b.ensemble('Jugendorchester', ens.root);
    await testDb.db.insert(clubSettings).values({ clubName: 'Musikverein Talheim' });
    const writer = await b.role('Schreiben', ['member.write']);
    const reader = await b.role('Lesen', ['member.read']);
    const nothing = await b.role('Nichts', []);
    ids.oskar = await b.user('Oskar');
    ids.yuna = await b.user('Yuna');
    ids.wanda = await b.user('Wanda');
    ids.anna = await b.user('Anna');
    ids.nobody = await b.user('Niemand');
    ids.ada = await b.user('Ada', { isAdmin: true });
    await b.member(ids.oskar, ens.orchestra, writer);
    await b.member(ids.yuna, ens.orchestra, reader);
    await b.member(ids.wanda, ens.youth, writer);
    await b.member(ids.anna, ens.orchestra, nothing);
    await b.member(ids.nobody, ens.youth, nothing);

    m.anna = await insertMember('Anna', ens.orchestra, '1985-04-12', { accountUserId: ids.anna });
    m.kim = await insertMember('Kim', ens.orchestra, addDays(today, -10 * 366));
    m.bert = await insertMember('Bert', ens.youth, '1970-01-30');

    t = await createTestApp(
      { controllers: [FormsController, ConsentCodeController], providers: [...privacyTestProviders(async () => new Response(null, { status: 204 })), FormsRepository, FormsService, ConsentCodeService] },
      { database: testDb.db, config: { APP_TIMEZONE: TIMEZONE, PUBLIC_BASE_URL: 'https://vm.example.org' }, providers: [{ provide: FILE_STORAGE, useValue: storage }, { provide: LegalService, useValue: legal }] },
    );
    registerMemberResolver(t);
    const consents = t.app.get(ConsentRepository);
    types.photo = await consents.createType({ name: 'Fotos', effects: ['photo-list'], text: 'Fotos von Auftritten dürfen erscheinen.', validFrom: '2020-01-01' });
    types.access = await consents.createType({ name: 'Zugang zu VM-Web', effects: ['account-access'], text: 'Der Verein darf ein Konto anlegen.', validFrom: '2020-01-01' });
  });

  afterAll(async () => {
    await t?.close();
    await testDb?.close();
  });

  describe('issuing forms (V-47)', () => {
    it('needs member.write and counts members with open consents', async () => {
      expect((await api('yuna', 'forms/overview')).status).toBe(403);
      const overview = await api('oskar', 'forms/overview');
      expect(overview.body).toMatchObject({ openConsents: 2, batches: [], ensembles: [{ id: ens.orchestra, name: 'Hauptorchester' }] });
    });

    it('creates a batch PDF with one code per member, sorted by ensemble', async () => {
      const issued = await api('oskar', 'forms/issue-batch', { kind: 'open-consents' });
      expect(issued.body).toMatchObject({ count: 2 });
      expect(codes).toHaveLength(2);
      const pdf = await api('oskar', `forms/batches/${issued.body.batchId}/pdf`);
      expect(pdf.type).toContain('application/pdf');
      expect(pdf.body).toBeGreaterThan(2000);
      const overview = await api('oskar', 'forms/overview');
      expect(overview.body.openConsents).toBe(0);
      expect(overview.body.batches[0]).toMatchObject({ kind: 'open-consents', count: 2, returned: 0, createdBy: 'Oskar', pdfAvailable: true });
      expect((await api('wanda', 'forms/overview')).body.batches).toEqual([]);
      expect((await api('wanda', `forms/batches/${issued.body.batchId}/pdf`)).status).toBe(404);
      expect((await api('ada', 'forms/overview')).body.batches).toHaveLength(1);
      expect((await api('oskar', 'forms/issue-batch', { kind: 'ensemble', ensembleId: ens.youth })).status).toBe(403);
      expect((await api('oskar', 'forms/issue-batch', { kind: 'members', memberIds: [m.bert] })).status).toBe(404);
      const audit = await testDb.db.select().from(auditEntries).where(eq(auditEntries.block, 'forms'));
      expect(audit.map((a) => a.memberId).sort()).toEqual([m.anna, m.kim].sort());
    });

    it('adds the privacy notice only when the generated policy is complete', async () => {
      expect((await api('oskar', 'forms/privacy-notice')).body).toMatchObject({ code: 'privacy-notice-unavailable' });
      legal.privacyMarkdown.mockResolvedValue('# Datenschutzerklärung\n\n## Verantwortlicher\n\nMusikverein Talheim e\\.V\\.\n\n- Auskunft\n');
      const notice = await api('oskar', 'forms/privacy-notice');
      expect(notice.type).toContain('application/pdf');
      const application = await api('oskar', 'forms/blank-application');
      expect(application.type).toContain('application/pdf');
      expect((await api('yuna', 'forms/blank-application')).status).toBe(403);
    });
  });

  describe('quick entry of paper (V-48)', () => {
    it('looks up a code only for members the person may change', async () => {
      const [anna, kim] = await Promise.all(codes.map((code) => api('oskar', `forms/lookup?code=${encodeURIComponent(code.toLowerCase().replace(/-/g, ' '))}`)));
      const byName = Object.fromEntries([anna, kim].map((r) => [r.body.member.name, r.body]));
      expect(byName['Anna Formular']).toMatchObject({ state: 'open', member: { needsGuardian: false } });
      expect(byName['Kim Formular']).toMatchObject({ state: 'open', member: { needsGuardian: true } });
      expect((await api('wanda', `forms/lookup?code=${codes[0]}`)).status).toBe(404);
      expect((await api('oskar', 'forms/lookup?code=EW-2222-2222')).status).toBe(404);
    });

    it('records the paper with a guardian below 16 and uses the code up', async () => {
      const kimCode = (await Promise.all(codes.map(async (code) => ({ code, r: await api('oskar', `forms/lookup?code=${code}`) })))).find((x) => x.r.body.member.name === 'Kim Formular')?.code as string;
      const body = { decisions: [{ consentTypeId: types.photo, decision: 'yes' }, { consentTypeId: types.access, decision: null }], receivedOn: today, grantedBy: null };
      expect((await api('oskar', `forms/${kimCode}/record-paper`, body)).body.errors[0].path).toBe('/body/grantedBy');
      const done = await api('oskar', `forms/${kimCode}/record-paper`, { ...body, grantedBy: 'Petra Formular' });
      expect(done.body).toMatchObject({ state: 'used', types: [{ name: 'Fotos', current: 'granted' }, { name: 'Zugang zu VM-Web', current: 'open' }] });
      const [consent] = await testDb.db.select().from(memberConsents).where(eq(memberConsents.memberId, m.kim));
      expect(consent).toMatchObject({ form: 'paper', grantedByName: 'Petra Formular', recordedBy: ids.oskar });
      expect((await api('oskar', `forms/${kimCode}/record-paper`, { ...body, grantedBy: 'Petra Formular' })).body.code).toBe('form-code-invalid');
      const overview = await api('oskar', 'forms/overview');
      expect(overview.body.recent[0]).toMatchObject({ name: 'Kim Formular', via: 'paper', granted: ['Fotos'], grantedBy: 'Petra Formular', recordedBy: 'Oskar' });
      expect(overview.body.batches[0].returned).toBe(1);
    });
  });

  describe('public code page (V-48)', () => {
    let annaCode = '';

    beforeAll(async () => {
      for (const code of codes) if ((await api('oskar', `forms/lookup?code=${code}`)).body.member.name === 'Anna Formular') annaCode = code;
    });

    it('resolves by who opens it', async () => {
      expect((await api(null, `consent-code/${annaCode}`)).body).toMatchObject({ state: 'anonymous', initials: 'A. F.', clubName: 'Musikverein Talheim', types: [{ name: 'Fotos', text: 'Fotos von Auftritten dürfen erscheinen.' }, { name: 'Zugang zu VM-Web' }] });
      expect((await api('anna', `consent-code/${annaCode}`)).body).toMatchObject({ state: 'self', name: 'Anna Formular', needsGuardian: false });
      expect((await api('oskar', `consent-code/${annaCode}`)).body).toEqual({ state: 'quick-entry', code: annaCode });
      expect((await api('nobody', `consent-code/${annaCode}`)).body).toEqual({ state: 'foreign' });
      expect((await api(null, 'consent-code/EW-2222-2222')).body).toEqual({ state: 'invalid' });
      expect((await api(null, 'consent-code/kaputt')).status).toBe(400);
    });

    it('lets the member decide without birth date when signed in, with CSRF', async () => {
      const body = { token: null, decisions: [{ consentTypeId: types.photo, decision: 'revoked' }], grantedBy: null };
      expect((await api('anna', `consent-code/${annaCode}/submit`, body, { csrf: false })).status).toBe(403);
      expect((await api(null, `consent-code/${annaCode}/submit`, body)).status).toBe(401);
      expect((await api('anna', `consent-code/${annaCode}/submit`, body)).status).toBe(204);
      expect((await api(null, `consent-code/${annaCode}`)).body).toEqual({ state: 'used' });
      const [consent] = await testDb.db.select().from(memberConsents).where(eq(memberConsents.memberId, m.anna));
      expect(consent).toMatchObject({ form: 'form-code', decision: 'revoked', recordedBy: ids.anna });
    });

    it('checks the birth date, locks after five failures and records anonymously', async () => {
      const reissued = await api('ada', 'forms/issue-batch', { kind: 'members', memberIds: [m.bert] });
      expect(reissued.body.count).toBe(1);
      const bertCode = codes[codes.length - 1];
      const wrong = await api(null, `consent-code/${bertCode}/verify`, { birthDate: '1970-01-31' });
      expect(wrong).toMatchObject({ status: 400, body: { code: 'form-code-mismatch' } });
      const right = await api(null, `consent-code/${bertCode}/verify`, { birthDate: '1970-01-30' });
      expect(right.body).toMatchObject({ name: 'Bert Formular', needsGuardian: false });
      expect((await api(null, `consent-code/${bertCode}/submit`, { token: 'x'.repeat(32), decisions: [{ consentTypeId: types.photo, decision: 'granted' }], grantedBy: null })).status).toBe(401);
      const submitted = await api(null, `consent-code/${bertCode}/submit`, { token: right.body.token, decisions: [{ consentTypeId: types.photo, decision: 'granted' }, { consentTypeId: types.access, decision: 'granted' }], grantedBy: null });
      expect(submitted.status).toBe(204);
      const audit = await testDb.db.select().from(auditEntries).where(eq(auditEntries.memberId, m.bert));
      expect(audit.filter((a) => a.block === 'consents').map((a) => [a.userName, a.field, a.newValue])).toEqual([
        ['Formular-Code', 'consent.Fotos', 'granted'],
        ['Formular-Code', 'consent.Zugang zu VM-Web', 'granted'],
      ]);

      await api('ada', 'forms/issue-batch', { kind: 'members', memberIds: [m.bert] });
      const lockCode = codes[codes.length - 1];
      for (let i = 0; i < 4; i++) expect((await api(null, `consent-code/${lockCode}/verify`, { birthDate: '2000-01-01' })).status).toBe(400);
      expect((await api(null, `consent-code/${lockCode}/verify`, { birthDate: '2000-01-01' })).status).toBe(423);
      expect((await api(null, `consent-code/${lockCode}/verify`, { birthDate: '1970-01-30' })).status).toBe(423);
      expect((await api(null, `consent-code/${lockCode}`)).body).toEqual({ state: 'locked' });
    });

    it('counts parallel wrong birth dates without letting more than five through', async () => {
      await api('ada', 'forms/issue-batch', { kind: 'members', memberIds: [m.bert] });
      const code = codes[codes.length - 1];
      const answers = await Promise.all(Array.from({ length: 12 }, (_, i) => api(null, `consent-code/${code}/verify`, { birthDate: `2000-01-${String(i + 1).padStart(2, '0')}` })));
      const statuses = answers.map((a) => a.status);
      expect(statuses.filter((x) => x === 400).length).toBeLessThanOrEqual(4);
      expect(statuses.filter((x) => x === 200)).toEqual([]);
      expect((await api(null, `consent-code/${code}/verify`, { birthDate: '1970-01-30' })).status).toBe(423);
    });

    it('invalidates a code and issues a new form', async () => {
      await api('ada', 'forms/issue-batch', { kind: 'members', memberIds: [m.bert] });
      const lost = codes[codes.length - 1];
      const result = await api('wanda', `forms/${lost}/invalidate`, { reissue: true });
      expect(result.body.batchId).toBeTruthy();
      expect((await api(null, `consent-code/${lost}`)).body).toEqual({ state: 'invalid' });
      expect((await api(null, `consent-code/${codes[codes.length - 1]}`)).body).toMatchObject({ state: 'anonymous' });
      expect((await api('wanda', `forms/${lost}/invalidate`, { reissue: false })).body.code).toBe('form-code-invalid');
    });

    it('checks a selection and replaces open forms on request', async () => {
      expect((await api('yuna', 'forms/check-batch', { memberIds: [m.anna] })).status).toBe(403);
      const check = await api('wanda', 'forms/check-batch', { memberIds: [m.anna, m.bert] });
      expect(check.body).toEqual({ eligible: [m.bert], withOpenForm: [m.bert] });
      const tasks = new ChecksRepository(testDb.db);
      const onlyBert = sql`${members.id} = ${m.bert}`;
      expect(await tasks.latestForms(onlyBert, today, 'exited')).toEqual([{ memberId: m.bert, state: 'open' }]);
      const before = (await testDb.db.select().from(consentForms).where(eq(consentForms.memberId, m.bert))).filter((f) => !f.usedAt && !f.invalidatedAt);
      expect(before.length).toBeGreaterThan(0);
      expect((await api('wanda', 'forms/issue-batch', { kind: 'members', memberIds: [m.bert], replaceOpen: true })).body.count).toBe(1);
      const after = (await testDb.db.select().from(consentForms).where(eq(consentForms.memberId, m.bert))).filter((f) => !f.usedAt && !f.invalidatedAt);
      expect(after).toHaveLength(1);
      expect(before.some((f) => f.id === after[0].id)).toBe(false);
      expect(await tasks.latestForms(onlyBert, addDays(today, 91), 'exited')).toEqual([{ memberId: m.bert, state: 'expired' }]);
    });

    it('slows down an address that tries many unknown codes', async () => {
      const cache = t.app.get<ICacheService>(CACHE_SERVICE);
      const known = codes[codes.length - 1];
      const forget = async () => {
        for (const ip of ['127.0.0.1', '::1', '::ffff:127.0.0.1']) await cache.delete(`consent-code:miss:${ip}`);
      };
      await forget();
      for (let i = 0; i < CODE_MISS_LIMIT.misses; i++) expect((await api(null, `consent-code/EW-2222-${String(2222 + i).slice(-4).replace(/[01]/g, '3')}`)).body).toEqual({ state: 'invalid' });
      expect(await api(null, `consent-code/${known}`)).toMatchObject({ status: 429, body: { code: 'rate-limited' } });
      expect((await api(null, `consent-code/${known}/verify`, { birthDate: '1970-01-30' })).status).toBe(429);
      await forget();
      expect((await api(null, `consent-code/${known}`)).status).toBe(200);
    });
  });

  it('removes batch PDFs after 90 days (V-47)', async () => {
    const overview = await api('ada', 'forms/overview');
    const result = await t.app.get(MaintenanceService).run(addDays(today, 91));
    expect(result.results['formPdfsRemoved']).toBe(overview.body.batches.length);
    expect((await api('ada', `forms/batches/${overview.body.batches[0].id}/pdf`)).status).toBe(404);
    expect(storage.files.size).toBe(0);
  });
});
