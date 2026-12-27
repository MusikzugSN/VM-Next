import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { SaveAccountBody, UpdateEntryBody } from '@vm-web/shared';
import { eq } from 'drizzle-orm';
import { PDFDocument } from 'pdf-lib';
import { todayIn } from '../common/time/today';
import { accountingCategories, accountingEntries, accountingReceipts, clubSettings } from '../db/schema';
import { MAIL_TRANSPORT, MailService } from '../mail/mail.service';
import { DocumentService } from '../members-core/documents/document.service';
import { SeedService } from '../seed/seed.service';
import { ClubSettingsRepository } from '../settings/club-settings.repository';
import { FILE_STORAGE } from '../storage/file-storage';
import { FsFileStorage } from '../storage/fs-file-storage';
import { MulterModule } from '@nestjs/platform-express';
import { ensureUploadTempDir } from '../common/files/upload-temp';
import { EnsembleResolvers } from '../access/ensemble-resolvers';
import { LibraryBuilder } from '../testing/library-builder';
import { createTestApp, type TestApp } from '../testing/test-app';
import { createTestDatabase, TEST_DATABASE_URL, type TestDatabase } from '../testing/test-database';
import { ACCOUNTING_CONTROLLERS, ACCOUNTING_PROVIDERS } from './accounting.providers';
import { AccountsRepository } from './accounts.repository';
import { EntriesRepository } from './entries.repository';

const TIMEZONE = 'Europe/Berlin';
type Who = 'kim' | 'jo' | 'vera' | 'paul' | 'mia';

describe.skipIf(!TEST_DATABASE_URL)('Buchhaltung (TEST_DATABASE_URL)', () => {
  let testDb: TestDatabase;
  let t: TestApp;
  let storageDir: string;
  const today = todayIn(TIMEZONE);
  const year = Number(today.slice(0, 4)) - 1;
  const ens = {} as Record<'root' | 'youth', string>;
  const ids = {} as Record<Who, string>;
  const accounts = {} as Record<'club' | 'youth', string>;
  const categories = {} as Record<'fees' | 'sheet' | 'catering', string>;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  type Reply = { status: number; body: any; headers: Headers };
  const send = async (who: Who, path: string, init: RequestInit = {}): Promise<Reply> => {
    const res = await fetch(`${t.baseUrl}/accounting/${path}`, { ...init, headers: { ...(init.headers as Record<string, string>), ...(await t.loginAs({ userId: ids[who] })) } });
    const body = res.headers.get('content-type')?.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer());
    return { status: res.status, body, headers: res.headers };
  };
  const get = (who: Who, path: string) => send(who, path);
  const post = (who: Who, path: string, body: unknown = {}) => send(who, path, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } });

  const account = (name: string, ensembleId: string, extra: Partial<SaveAccountBody> = {}): SaveAccountBody => ({
    name,
    type: 'cash',
    iban: null,
    numberPrefix: '',
    ensembleId,
    openingCents: 10_000,
    openingOn: `${year}-01-01`,
    warnNegative: true,
    ...extra,
  });
  const split = (amountCents: number, categoryId: string, sphere: 'ideal' | 'purpose' | 'business') => ({ amountCents, categoryId, sphere, vatRate: 0 as const, areaId: null, projectId: null });
  const filled = (accountId: string, bookedOn: string, splits: UpdateEntryBody['splits'], text = 'Buchung'): UpdateEntryBody => ({
    accountId,
    counterAccountId: null,
    bookedOn,
    amountCents: splits.reduce((sum, part) => sum + part.amountCents, 0),
    text,
    contact: 'Musikhaus',
    splits,
  });
  const draft = async (who: Who, body: UpdateEntryBody): Promise<string> => {
    const created = await post(who, 'entries/create', { kind: 'booking', accountId: body.accountId, bookedOn: body.bookedOn, amountCents: body.amountCents, text: body.text });
    expect(created.status).toBe(201);
    expect((await post(who, `entries/${created.body.id}/update-details`, body)).status).toBe(204);
    return created.body.id;
  };
  const posted = async (who: Who, body: UpdateEntryBody): Promise<string> => {
    const id = await draft(who, body);
    expect((await post(who, `entries/${id}/post`)).status).toBe(204);
    return id;
  };
  const upload = async (who: Who, ensembleId: string, files: [string, Uint8Array][]) => {
    const form = new FormData();
    for (const [name, bytes] of files) form.append('files', new Blob([bytes as Uint8Array<ArrayBuffer>]), name);
    return send(who, `receipts/upload?ensembleId=${ensembleId}`, { method: 'POST', body: form });
  };
  const pdf = async () => {
    const doc = await PDFDocument.create();
    doc.addPage();
    return doc.save();
  };

  beforeAll(async () => {
    testDb = await createTestDatabase('accounting');
    storageDir = await mkdtemp(join(tmpdir(), 'vmweb-accounting-'));
    const storage = new FsFileStorage(storageDir);
    await storage.init();
    const b = new LibraryBuilder(testDb.db);
    ens.root = await b.ensemble('Verein', null);
    ens.youth = await b.ensemble('Jugendorchester', ens.root);
    await testDb.db.insert(clubSettings).values({ clubName: 'Musikverein Talheim' });
    const roles: [Who, 'root' | 'youth', Parameters<LibraryBuilder['role']>[1]][] = [
      ['kim', 'root', ['accounting.book', 'accounting.close', 'accounting.settings']],
      ['jo', 'youth', ['accounting.book']],
      ['vera', 'youth', ['accounting.view']],
      ['paul', 'root', ['accounting.audit']],
      ['mia', 'root', ['sheet.upload']],
    ];
    for (const [who, ensemble, permissions] of roles) {
      ids[who] = await b.user(who);
      await b.member(ids[who], ens[ensemble], await b.role(`Rolle ${who}`, permissions));
    }
    await new SeedService(testDb.db).runAccountingSeed();
    const idOf = async (name: string) => (await testDb.db.select().from(accountingCategories).where(eq(accountingCategories.name, name)))[0].id;
    categories.fees = await idOf('Mitgliedsbeiträge');
    categories.sheet = await idOf('Noten');
    categories.catering = await idOf('Bewirtung');

    t = await createTestApp(
      { imports: [MulterModule.register({ dest: ensureUploadTempDir() })], controllers: ACCOUNTING_CONTROLLERS, providers: [...ACCOUNTING_PROVIDERS, DocumentService, ClubSettingsRepository, MailService, { provide: MAIL_TRANSPORT, useValue: null }] },
      { database: testDb.db, providers: [{ provide: FILE_STORAGE, useValue: storage }], config: { APP_TIMEZONE: TIMEZONE } },
    );
    const resolvers = t.app.get(EnsembleResolvers);
    resolvers.register('accounting-account', (id) => t.app.get(AccountsRepository).ensembleOf(id));
    resolvers.register('accounting-entry', (id) => t.app.get(EntriesRepository).ensembleOf(id));

    expect((await post('kim', 'accounts/create', account('Vereinskonto', ens.root, { type: 'bank', iban: 'DE89 3704 0044 0532 0130 00', openingCents: 100_000 }))).status).toBe(204);
    expect((await post('jo', 'accounts/create', account('Jugendkasse', ens.youth, { numberPrefix: 'JK-' }))).status).toBe(204);
    const { items } = (await get('kim', 'accounts')).body;
    accounts.club = items.find((item: { name: string }) => item.name === 'Vereinskonto').id;
    accounts.youth = items.find((item: { name: string }) => item.name === 'Jugendkasse').id;
  });

  afterAll(async () => {
    await t?.close();
    await testDb?.close();
    if (storageDir) await rm(storageDir, { recursive: true, force: true });
  });

  it('keeps people without accounting rights out and shows others only their accounts (BU-2)', async () => {
    for (const path of ['overview', 'options', 'entries', 'receipts', 'accounts', `closing?year=${year}`, `report?year=${year}`, `audit?year=${year}`, 'settings', `journal/export?year=${year}`, `audit/export?year=${year}`]) {
      expect((await get('mia', path)).status, path).toBe(403);
    }
    expect((await get('mia', 'nav-counts')).body).toEqual({ drafts: 0, openReceipts: 0, openClaims: 0, canClaim: true });
    expect((await get('vera', 'accounts')).body.items.map((item: { name: string }) => item.name)).toEqual(['Jugendkasse']);
    expect((await get('paul', 'accounts')).body.items).toHaveLength(2);
    expect((await get('jo', `accounts/${accounts.club}/history`)).status).toBe(404);
    expect((await post('jo', 'accounts/create', account('Fremd', ens.root, { numberPrefix: 'X-' }))).status).toBe(404);
    expect((await post('vera', `accounts/${accounts.youth}/archive`)).status).toBe(403);
    expect((await post('paul', 'entries/create', { kind: 'booking', accountId: accounts.youth, bookedOn: `${year}-01-02`, amountCents: 1, text: 'x' })).status).toBe(404);
    expect((await get('jo', 'settings')).status).toBe(403);
    expect((await get('jo', `closing?year=${year}`)).status).toBe(403);
    expect((await post('paul', 'closing/close-month', { year, month: 1 })).status).toBe(403);
    expect((await post('kim', 'audit/finish', { year })).status).toBe(403);
    expect((await get('kim', `audit/export?year=${year}`)).status).toBe(403);
  });

  it('checks account data', async () => {
    expect((await post('kim', 'accounts/create', account('Konto', ens.root, { type: 'bank', iban: 'DE00 1234', numberPrefix: 'K-' }))).body.errors).toEqual([{ path: '/body/iban', code: 'invalid_format' }]);
    expect((await post('kim', 'accounts/create', account('Zweite Kasse', ens.root, { numberPrefix: 'JK-' }))).body.code).toBe('name-taken');
  });

  it('posts only complete entries, numbers them per account and year and freezes them (BU-4, BU-5)', async () => {
    const body = filled(accounts.youth, `${year}-01-10`, [split(-3000, categories.sheet, 'purpose'), split(-500, categories.sheet, 'ideal')], 'Noten Frühjahr');
    const id = await draft('jo', { ...body, amountCents: -4000 });
    expect((await post('jo', `entries/${id}/post`)).body).toMatchObject({ code: 'entry-incomplete', errors: [{ path: '/entry/sum', code: 'incomplete' }] });
    expect((await post('jo', `entries/${id}/update-details`, body)).status).toBe(204);
    expect((await post('vera', `entries/${id}/post`)).status).toBe(403);
    expect((await post('jo', `entries/${id}/post`)).status).toBe(204);

    const details = (await get('vera', `entries/${id}/details`)).body;
    expect(details).toMatchObject({ status: 'posted', number: `JK-${year}-0001`, canEdit: false, contact: 'Musikhaus' });
    expect(details.splits.map((part: { amountCents: number }) => part.amountCents)).toEqual([-3000, -500]);
    expect(details.log.map((row: { action: string }) => row.action)).toEqual(['created', 'updated', 'posted']);
    expect((await get('jo', `entries/${id}/details`)).body.canEdit).toBe(true);

    for (const action of ['post', 'delete']) expect((await post('jo', `entries/${id}/${action}`)).body.code).toBe('entry-posted');
    expect((await post('jo', `entries/${id}/update-details`, body)).body.code).toBe('entry-posted');
    expect((await post('jo', `accounts/${accounts.youth}/update-details`, account('Jugendkasse', ens.youth, { numberPrefix: 'JK-', openingCents: 1 }))).body.code).toBe('account-in-use');
  });

  it('rejects dates in the future and before the opening (BU-4)', async () => {
    const tomorrow = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
    const create = (bookedOn: string) => post('kim', 'entries/create', { kind: 'booking', accountId: accounts.club, bookedOn, amountCents: 1, text: 'x' });
    expect((await create(tomorrow)).body.errors).toEqual([{ path: '/body/bookedOn', code: 'date_in_future' }]);
    expect((await create(`${year - 1}-12-31`)).body.errors).toEqual([{ path: '/body/bookedOn', code: 'before_opening' }]);
  });

  it('gives every number once when entries are posted at the same time (BU-5)', async () => {
    const drafts = await Promise.all(Array.from({ length: 8 }, (_, i) => draft('kim', filled(accounts.club, `${year}-01-15`, [split(1000 + i, categories.fees, 'ideal')], `Beitrag ${i}`))));
    const results = await Promise.all([...drafts, drafts[0]].map((id) => post('kim', `entries/${id}/post`)));
    expect(results.map((result) => result.status).sort()).toEqual([204, 204, 204, 204, 204, 204, 204, 204, 409]);
    const rows = await testDb.db.select({ number: accountingEntries.number }).from(accountingEntries).where(eq(accountingEntries.accountId, accounts.club));
    expect(rows.map((row) => row.number).sort()).toEqual(Array.from({ length: 8 }, (_, i) => `${year}-000${i + 1}`));
    expect((await get('kim', `closing?year=${year}`)).body.chain).toEqual({ length: 9, intact: true, brokenAt: null });
  });

  it('reverses once and never a reversal (BU-6)', async () => {
    const id = await posted('jo', filled(accounts.youth, `${year}-01-20`, [split(2500, categories.catering, 'business')], 'Kuchen'));
    const reversals = await Promise.all([1, 2].map(() => post('jo', `entries/${id}/reverse`, { bookedOn: `${year}-01-21`, reason: 'Falsche Kasse' })));
    expect(reversals.map((result) => result.status).sort()).toEqual([201, 409]);
    const reversalId = reversals.find((result) => result.status === 201)?.body.id;
    const reversal = (await get('jo', `entries/${reversalId}/details`)).body;
    expect(reversal).toMatchObject({ kind: 'reversal', status: 'posted', amountCents: -2500, number: `JK-${year}-0003`, reverses: { id, number: `JK-${year}-0002` } });
    expect((await get('jo', `entries/${id}/details`)).body.reversedBy.id).toBe(reversalId);
    expect((await post('jo', `entries/${reversalId}/reverse`, { bookedOn: `${year}-01-22`, reason: 'x' })).status).toBe(409);
    const business = (await get('kim', `report?year=${year}`)).body.spheres.find((row: { sphere: string }) => row.sphere === 'business');
    expect(business).toMatchObject({ incomeCents: 0, expenseCents: 0 });
  });

  it('moves money between two accounts only with rights on both (BU-7)', async () => {
    const transfer = { kind: 'transfer', accountId: accounts.club, counterAccountId: accounts.youth, bookedOn: `${year}-01-25`, amountCents: 5000, text: 'Wechselgeld' };
    expect((await post('jo', 'entries/create', { ...transfer, accountId: accounts.youth, counterAccountId: accounts.club })).status).toBe(403);
    expect((await post('kim', 'entries/create', { ...transfer, counterAccountId: accounts.club })).body.errors[0].code).toBe('same_account');
    const { id } = (await post('kim', 'entries/create', transfer)).body;
    expect((await post('kim', `entries/${id}/post`)).status).toBe(204);
    const balance = async (accountId: string) => (await get('kim', 'accounts')).body.items.find((item: { id: string }) => item.id === accountId).balanceCents;
    expect(await balance(accounts.youth)).toBe(10_000 - 3500 + 5000);
    expect(await balance(accounts.club)).toBe(100_000 + 8028 - 5000);
    expect((await get('jo', `entries/${id}/details`)).body.amountCents).toBe(-5000);
  });

  it('stores receipts, seals them on posting and protects them (BU-8, BU-9)', async () => {
    const file = await pdf();
    expect((await upload('vera', ens.youth, [['a.pdf', file]])).status).toBe(403);
    expect((await upload('jo', ens.root, [['a.pdf', file]])).status).toBe(404);
    expect((await upload('jo', ens.youth, [['a.html', Buffer.from('<html></html>')]])).body).toMatchObject({ code: 'unsupported-media-type', errors: [{ path: '/files/0', code: 'unsupported' }] });
    const { ids: created } = (await upload('jo', ens.youth, [['Rechnung März.pdf', file], ['zwei.pdf', file]])).body;
    expect((await get('vera', 'receipts?view=open')).body).toMatchObject({ openCount: 2, items: [{ fileName: 'zwei.pdf' }, { fileName: 'Rechnung März.pdf' }] });

    const { id } = (await post('jo', `receipts/${created[0]}/create-entry`, { accountId: accounts.youth })).body;
    expect((await post('jo', `receipts/${created[0]}/create-entry`, { accountId: accounts.youth })).status).toBe(409);
    expect((await post('jo', `receipts/${created[0]}/delete`)).body.code).toBe('in-use');
    await post('jo', `entries/${id}/update-details`, filled(accounts.youth, `${year}-01-28`, [split(-100, categories.sheet, 'purpose')]));
    expect((await post('jo', `entries/${id}/post`)).status).toBe(204);
    expect((await post('jo', `entries/${id}/unlink-receipt`, { receiptId: created[0] })).body.code).toBe('entry-posted');
    expect((await post('jo', `entries/${id}/link-receipt`, { receiptId: created[1] })).status).toBe(204);
    const receipts = (await get('jo', `entries/${id}/details`)).body.receipts;
    expect(Object.fromEntries(receipts.map((receipt: { id: string; sealed: boolean }) => [receipt.id, receipt.sealed]))).toEqual({ [created[0]]: true, [created[1]]: false });

    const download = await get('vera', `receipts/${created[0]}/file`);
    expect(Buffer.compare(download.body, Buffer.from(file))).toBe(0);
    expect(download.headers.get('content-disposition')).toContain('inline');
    expect((await get('kim', `closing?year=${year}`)).body.chain.intact).toBe(true);
    await testDb.db.update(accountingReceipts).set({ sha256: 'x' }).where(eq(accountingReceipts.id, created[1]));
    expect((await get('kim', `closing?year=${year}`)).body.chain.intact).toBe(true);
  });

  it('creates an own receipt and deletes an unused one (BU-8)', async () => {
    const body = { ensembleId: ens.root, issuedOn: `${year}-01-05`, amountCents: 1250, recipient: 'Parkhaus', purpose: 'Parken', reason: 'Automat ohne Quittung' };
    const { ids: created } = (await post('kim', 'receipts/create-own', body)).body;
    expect((await get('jo', `receipts/${created[0]}/file`)).status).toBe(404);
    expect((await get('kim', `receipts/${created[0]}/file`)).body.subarray(0, 5).toString()).toBe('%PDF-');
    expect((await post('jo', `receipts/${created[0]}/delete`)).status).toBe(404);
    expect((await post('kim', `receipts/${created[0]}/delete`)).status).toBe(204);
    expect((await get('kim', `receipts/${created[0]}/file`)).status).toBe(404);
  });

  it('finds entries by text, number and amount and counts without transfers', async () => {
    const found = async (query: string) => (await get('kim', `entries?${query}`)).body;
    expect((await found(`q=${encodeURIComponent('Noten Früh')}`)).items).toHaveLength(1);
    expect((await found(`q=${encodeURIComponent('35,00')}`)).items[0].number).toBe(`JK-${year}-0001`);
    expect((await found(`accountId=${accounts.youth}`)).total).toEqual({ count: 5, sumCents: -3600 });
    const first = await found('limit=4');
    const second = await found(`limit=4&cursor=${first.nextCursor}`);
    expect(new Set([...first.items, ...second.items].map((row: { id: string }) => row.id)).size).toBe(8);
    expect((await get('vera', 'entries')).body.total.count).toBe(5);
    expect((await found('view=without-receipt')).total.count).toBe(9);
  });

  it('closes months one after the other and then blocks them (BU-10)', async () => {
    const close = (month: number, of = year) => post('kim', 'closing/close-month', { year: of, month });
    const id = await draft('kim', filled(accounts.club, `${year}-01-30`, [split(100, categories.fees, 'ideal')]));
    expect((await close(2)).body.errors.map((error: { code: string }) => error.code)).toContain('earlier_month_open');
    expect((await close(1)).body).toMatchObject({ code: 'closing-blocked', errors: [{ code: 'drafts' }] });
    expect((await post('kim', `entries/${id}/delete`)).status).toBe(204);
    const results = await Promise.all([close(1), close(1)]);
    expect(results.map((result) => result.status).sort()).toEqual([204, 409]);
    const late = await post('kim', 'entries/create', { kind: 'booking', accountId: accounts.club, bookedOn: `${year}-01-31`, amountCents: 1, text: 'x' });
    expect(late.body.code).toBe('period-closed');
    expect((await post('kim', 'accounts/create', account('Späte Kasse', ens.root, { numberPrefix: 'S-' }))).body.code).toBe('period-closed');

    const closedEntry = (await get('kim', 'entries?q=Noten%20Fr')).body.items[0].id;
    expect((await post('kim', `entries/${closedEntry}/reverse`, { bookedOn: `${year}-01-31`, reason: 'x' })).body.code).toBe('period-closed');
    expect((await post('kim', 'closing/close-year', { year })).body.code).toBe('closing-blocked');
    for (let month = 2; month <= 12; month++) expect((await close(month)).status).toBe(204);
    expect((await get('kim', `closing?year=${year}`)).body).toMatchObject({ canCloseYear: true, yearClosed: false, openings: [{ name: 'Vereinskonto' }, { name: 'Jugendkasse' }] });
    expect((await post('kim', 'closing/close-year', { year })).status).toBe(204);
    const current = Number(today.slice(0, 4));
    const month = Number(today.slice(5, 7));
    expect((await close(month, current)).body.code).toBe('closing-blocked');
  });

  it('reports a result that explains the change of the balances (BU-11)', async () => {
    const report = (await get('kim', `report?year=${year}`)).body;
    expect(report).toMatchObject({ complete: true, provisional: false });
    expect(report.assetsTotal.transfersCents).toBe(0);
    expect(report.assetsTotal.startCents + report.total.resultCents).toBe(report.assetsTotal.endCents);
    expect(report.spheres.reduce((sum: number, row: { resultCents: number }) => sum + row.resultCents, 0)).toBe(report.total.resultCents);
    const youth = (await get('jo', `report?year=${year}`)).body;
    expect(youth).toMatchObject({ complete: false, assetsTotal: { transfersCents: 5000 }, total: { resultCents: -3600 } });
    expect((await get('jo', `report?year=${year}&ensembleId=${ens.root}`)).status).toBe(404);
    expect((await get('kim', `report/export?year=${year}&format=pdf`)).body.subarray(0, 5).toString()).toBe('%PDF-');
    expect((await get('kim', `report/export?year=${year}&format=xlsx`)).body.subarray(0, 2).toString()).toBe('PK');
    const csv = (await get('jo', `journal/export?year=${year}`)).body.toString();
    expect(csv.split('\r\n')).toHaveLength(8);
    expect(csv).not.toContain('Beitrag');
    const overview = (await get('jo', 'overview')).body;
    expect(overview).toMatchObject({ complete: false, business: null, drafts: 0 });
    expect((await get('kim', 'overview')).body.business).toEqual({ incomeCents: 0, limitCents: 5_000_000, warnCents: 4_500_000 });
  });

  it('runs a cash audit with questions, counted balances and an export (BU-12)', async () => {
    const audit = async (who: Who) => (await get(who, `audit?year=${year}`)).body;
    expect((await post('paul', 'audit/questions/create', { year, entryNumber: 'JK-1', text: '?' })).body.errors).toEqual([{ path: '/body/entryNumber', code: 'unknown_entry' }]);
    expect((await post('paul', 'audit/questions/create', { year, entryNumber: `JK-${year}-0001`, text: 'Wofür?' })).status).toBe(204);
    expect((await post('paul', 'audit/questions/create', { year, entryNumber: `${year}-0001`, text: 'Von wem?' })).status).toBe(204);
    const [question] = (await audit('jo')).questions;
    expect((await audit('jo')).questions).toHaveLength(1);
    expect(question).toMatchObject({ status: 'open', canAnswer: true, entry: { number: `JK-${year}-0001` } });
    expect((await post('vera', `audit/questions/${question.id}/answer`, { text: 'x' })).status).toBe(404);
    expect((await post('jo', `audit/questions/${question.id}/answer`, { text: 'Für das Frühjahr' })).status).toBe(204);
    expect((await get('kim', 'overview')).body.openQuestions).toBe(2);

    const before = await audit('paul');
    expect(before).toMatchObject({ canAudit: true, canFinish: false, auditors: [{ name: 'paul', alsoBooks: false }] });
    for (const row of before.balances) expect((await post('paul', 'audit/set-balance', { year, accountId: row.accountId, countedCents: row.expectedCents, receiptId: null })).status).toBe(204);
    expect((await post('paul', 'audit/finish', { year })).body.code).toBe('audit-incomplete');
    for (const item of before.questions) expect((await post('paul', `audit/questions/${item.id}/resolve`)).status).toBe(204);
    expect((await audit('paul')).canFinish).toBe(true);
    expect((await get('paul', `audit/export?year=${year}`)).body.subarray(0, 2).toString()).toBe('PK');
    expect((await post('paul', 'audit/finish', { year })).status).toBe(204);
    expect((await post('paul', 'audit/set-balance', { year, accountId: accounts.club, countedCents: 1, receiptId: null })).body.code).toBe('audit-finished');
    expect(await audit('paul')).toMatchObject({ status: 'finished', finishedBy: 'paul', canAudit: false });
  });

  it('keeps the direction of a used category and guards the tax limit (BU-3)', async () => {
    const change = (id: string, body: object) => post('kim', `categories/${id}/update-details`, body);
    expect((await change(categories.fees, { name: 'Beiträge', direction: 'expense', sphere: 'ideal' })).body.errors).toEqual([{ path: '/body/direction', code: 'in_use' }]);
    expect((await change(categories.fees, { name: 'Beiträge', direction: 'income', sphere: 'ideal' })).status).toBe(204);
    expect((await post('kim', 'categories/create', { name: 'beiträge', direction: 'income', sphere: 'ideal' })).body.code).toBe('name-taken');
    expect((await post('kim', 'projects/create', { name: 'Konzertreise', ensembleId: ens.youth })).status).toBe(204);
    expect((await post('kim', 'areas/create', { name: 'Jugendarbeit' })).status).toBe(204);
    const tax = { smallBusiness: true, businessLimitCents: 5_000_000, businessWarnCents: 4_500_000, mileageRateCents: 30, claimIbanDays: 90, claimMails: true };
    expect((await get('kim', 'settings')).body.tax).toEqual(tax);
    expect((await post('kim', 'settings/update-tax', { ...tax, businessLimitCents: 1, businessWarnCents: 2 })).body.errors).toEqual([{ path: '/body/businessWarnCents', code: 'above_limit' }]);
    expect((await post('kim', 'settings/update-tax', { ...tax, claimIbanDays: 0 })).status).toBe(400);
    expect((await post('kim', 'settings/update-tax', { ...tax, claimIbanDays: 30 })).status).toBe(204);
    expect((await get('kim', 'settings')).body.tax.claimIbanDays).toBe(30);
    expect((await get('kim', 'settings')).body).toMatchObject({ projects: [{ name: 'Konzertreise', ensemble: { name: 'Jugendorchester' } }], areas: [{ name: 'Jugendarbeit' }] });
  });

  it('names the first entry that was changed past the application (BU-5)', async () => {
    await testDb.db.update(accountingEntries).set({ amountCents: -1 }).where(eq(accountingEntries.number, `JK-${year}-0001`));
    expect((await get('paul', `closing?year=${year}`)).body.chain).toMatchObject({ intact: false, brokenAt: `JK-${year}-0001` });
  });
});
