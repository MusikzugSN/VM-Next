import { MulterModule } from '@nestjs/platform-express';
import { addDays, EMPTY_DONATION_SETTINGS, type CreateClaimMeta, type DonationSettings } from '@vm-web/shared';
import { eq } from 'drizzle-orm';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { decodePDFRawStream, PDFDocument, PDFRawStream } from 'pdf-lib';
import { EnsembleResolvers } from '../access/ensemble-resolvers';
import { ensureUploadTempDir } from '../common/files/upload-temp';
import { uuidv7 } from '../common/ids/uuid-v7';
import { todayIn } from '../common/time/today';
import { accountingCategories, accountingClaimItems, accountingEntries, accountingProjects, clubSettings, legalData, members } from '../db/schema';
import { MAIL_TRANSPORT, MailService } from '../mail/mail.service';
import { DocumentService } from '../members-core/documents/document.service';
import { germanDate } from '../members-core/documents/text-layout';
import { SeedService } from '../seed/seed.service';
import { ClubSettingsRepository } from '../settings/club-settings.repository';
import { FILE_STORAGE } from '../storage/file-storage';
import { FsFileStorage } from '../storage/fs-file-storage';
import { pdfText } from '../testing/pdf-text';
import { LibraryBuilder } from '../testing/library-builder';
import { createTestApp, type TestApp } from '../testing/test-app';
import { createTestDatabase, TEST_DATABASE_URL, type TestDatabase } from '../testing/test-database';
import { ACCOUNTING_CONTROLLERS, ACCOUNTING_PROVIDERS } from './accounting.providers';
import { AccountsRepository } from './accounts.repository';
import { ClaimsRepository } from './claims.repository';
import { ClaimsService } from './claims.service';
import { EntriesRepository } from './entries.repository';

const TIMEZONE = 'Europe/Berlin';
const IBAN = 'DE89370400440532013000';
const REASON = 'Der Parkautomat druckt keine Quittung.';
const missing = (spentOn: string) => ({ kind: 'missing' as const, text: 'Parkgebühr Stadthalle', spentOn, amountCents: 350, reason: REASON });
type Who = 'kim' | 'jo' | 'vera' | 'mia' | 'ole' | 'sam';

async function pdfText(bytes: Uint8Array): Promise<string> {
  const doc = await PDFDocument.load(bytes);
  const streams = doc.context.enumerateIndirectObjects().flatMap(([, object]) => (object instanceof PDFRawStream ? [Buffer.from(decodePDFRawStream(object).decode()).toString('latin1')] : []));
  return streams.flatMap((stream) => [...stream.matchAll(/<([0-9A-F]+)> Tj/g)].map(([, hex]) => new TextDecoder('windows-1252').decode(Buffer.from(hex, 'hex')))).join(' ');
}

describe.skipIf(!TEST_DATABASE_URL)('Auslagenerstattung (TEST_DATABASE_URL)', () => {
  let testDb: TestDatabase;
  let t: TestApp;
  let storageDir: string;
  const today = todayIn(TIMEZONE);
  const ens = {} as Record<'root' | 'youth' | 'choir', string>;
  const ids = {} as Record<Who, string>;
  const accounts = {} as Record<'club' | 'youth', string>;
  const categories = {} as Record<'sheet' | 'rent' | 'donation', string>;
  const projects = { camp: uuidv7(), old: uuidv7() };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  type Reply = { status: number; body: any };
  const send = async (who: Who, path: string, init: RequestInit = {}): Promise<Reply> => {
    const res = await fetch(`${t.baseUrl}/accounting/${path}`, { ...init, headers: { ...(init.headers as Record<string, string>), ...(await t.loginAs({ userId: ids[who] })) } });
    return { status: res.status, body: res.headers.get('content-type')?.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer()) };
  };
  const get = (who: Who, path: string) => send(who, path);
  const post = (who: Who, path: string, body: unknown = {}) => send(who, path, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } });

  const meta = (change: Partial<CreateClaimMeta> = {}): CreateClaimMeta => ({
    title: 'Zeltlager: Bastelmaterial',
    ensembleId: ens.youth,
    projectId: projects.camp,
    iban: 'DE89 3704 0044 0532 0130 00',
    waived: false,
    items: [
      { kind: 'receipt', text: 'Bastelbedarf Kunterbunt', spentOn: today, amountCents: 4890 },
      { kind: 'travel', text: 'Fahrt zum Einkauf', spentOn: today, km: 42 },
    ],
    ...change,
  });
  const submit = async (who: Who, body: CreateClaimMeta, files?: Uint8Array[]) => {
    const doc = await PDFDocument.create();
    doc.addPage();
    const form = new FormData();
    form.append('meta', JSON.stringify(body));
    for (const bytes of files ?? [await doc.save()]) form.append('files', new Blob([bytes as Uint8Array<ArrayBuffer>]), 'bon.pdf');
    return send(who, 'claims/create', { method: 'POST', body: form });
  };
  const submitted = async (who: Who, body = meta(), files?: Uint8Array[]): Promise<string> => {
    const { status, body: created } = await submit(who, body, files);
    expect(status).toBe(201);
    return created.id;
  };
  const details = async (who: Who, id: string) => (await get(who, `claims/${id}/details`)).body;
  const approval = async (who: Who, id: string, change: Record<string, unknown> = {}) => ({
    accountId: accounts.youth,
    bookedOn: today,
    categories: (await details(who, id)).items.map((item: { id: string }) => ({ itemId: item.id, categoryId: categories.sheet })),
    donationCategoryId: null,
    ...change,
  });
  const approve = async (who: Who, id: string, change: Record<string, unknown> = {}) => post(who, `claims/${id}/approve`, await approval(who, id, change));
  const storedFiles = async () => (await readdir(join(storageDir, 'receipts')).catch(() => [])).length;

  beforeAll(async () => {
    testDb = await createTestDatabase('claims');
    storageDir = await mkdtemp(join(tmpdir(), 'vmweb-claims-'));
    const storage = new FsFileStorage(storageDir);
    await storage.init();
    const b = new LibraryBuilder(testDb.db);
    ens.root = await b.ensemble('Verein', null);
    ens.youth = await b.ensemble('Jugendorchester', ens.root);
    ens.choir = await b.ensemble('Chor', ens.root);
    await testDb.db.insert(clubSettings).values({ clubName: 'Musikverein Talheim' });
    const people: [Who, keyof typeof ens, Parameters<LibraryBuilder['role']>[1]][] = [
      ['kim', 'root', ['accounting.book']],
      ['jo', 'youth', ['accounting.book']],
      ['vera', 'youth', ['accounting.view']],
      ['mia', 'youth', ['sheet.upload']],
      ['ole', 'choir', ['sheet.upload']],
      ['sam', 'root', ['accounting.settings']],
    ];
    for (const [who, ensemble, permissions] of people) {
      ids[who] = await b.user(who);
      await b.member(ids[who], ens[ensemble], await b.role(`Rolle ${who}`, permissions));
    }
    await new SeedService(testDb.db).runAccountingSeed();
    const idOf = async (name: string) => (await testDb.db.select().from(accountingCategories).where(eq(accountingCategories.name, name)))[0].id;
    categories.sheet = await idOf('Noten');
    categories.rent = await idOf('Raummiete');
    categories.donation = await idOf('Spenden');
    await testDb.db.insert(accountingProjects).values([
      { id: projects.camp, name: 'Zeltlager', ensembleId: ens.youth },
      { id: projects.old, name: 'Alte Reise', ensembleId: ens.youth, finished: true },
    ]);

    t = await createTestApp(
      { imports: [MulterModule.register({ dest: ensureUploadTempDir() })], controllers: ACCOUNTING_CONTROLLERS, providers: [...ACCOUNTING_PROVIDERS, DocumentService, ClubSettingsRepository, MailService, { provide: MAIL_TRANSPORT, useValue: null }] },
      { database: testDb.db, providers: [{ provide: FILE_STORAGE, useValue: storage }], config: { APP_TIMEZONE: TIMEZONE } },
    );
    const resolvers = t.app.get(EnsembleResolvers);
    resolvers.register('accounting-account', (id) => t.app.get(AccountsRepository).ensembleOf(id));
    resolvers.register('accounting-entry', (id) => t.app.get(EntriesRepository).ensembleOf(id));
    resolvers.register('accounting-claim', (id) => t.app.get(ClaimsRepository).ensembleOf(id));

    const account = { type: 'bank', iban: null, openingCents: 100_000, openingOn: `${today.slice(0, 4)}-01-01`, warnNegative: true };
    await post('kim', 'accounts/create', { ...account, name: 'Vereinskonto', ensembleId: ens.root, numberPrefix: '' });
    await post('kim', 'accounts/create', { ...account, name: 'Jugendkasse', ensembleId: ens.youth, numberPrefix: 'JK-' });
    for (const item of (await get('kim', 'accounts')).body.items) accounts[item.name === 'Jugendkasse' ? 'youth' : 'club'] = item.id;
  });

  afterAll(async () => {
    await t?.close();
    await testDb?.close();
    if (storageDir) await rm(storageDir, { recursive: true, force: true });
  });

  it('offers the club and the own ensembles that have an account (BU-13)', async () => {
    const options = (await get('mia', 'claims/options')).body;
    expect(options.ensembles.map((ensemble: { name: string }) => ensemble.name)).toEqual(['Verein', 'Jugendorchester']);
    expect(options.projects.map((project: { name: string }) => project.name)).toEqual(['Zeltlager']);
    expect(options).toMatchObject({ mileageRateCents: 30, lastIban: null, today });
    const foreign = (await get('ole', 'claims/options')).body;
    expect(foreign.ensembles.map((ensemble: { name: string }) => ensemble.name)).toEqual(['Verein']);
    expect(foreign.projects).toEqual([]);
  });

  it('checks a claim before it stores anything (BU-13)', async () => {
    const before = await storedFiles();
    const tomorrow = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
    expect((await submit('mia', meta({ iban: null }))).body.errors).toEqual([{ path: '/body/meta/iban', code: 'required' }]);
    expect((await submit('mia', meta(), [])).body.errors).toEqual([{ path: '/body/meta/items', code: 'count_mismatch' }]);
    expect((await submit('mia', meta(), [new Uint8Array([1, 2, 3])])).body.errors).toEqual([{ path: '/files/0', code: 'unsupported' }]);
    expect((await submit('mia', meta({ items: [{ kind: 'travel', text: 'Fahrt', spentOn: tomorrow, km: 1 }] }), [])).body.errors).toEqual([{ path: '/body/meta/items/0/spentOn', code: 'date_in_future' }]);
    expect((await submit('mia', meta({ projectId: projects.old }))).status).toBe(404);
    expect((await submit('mia', meta({ ensembleId: ens.root }))).status).toBe(404);
    expect((await submit('ole', meta({ projectId: null }))).status).toBe(404);
    expect(await storedFiles()).toBe(before);
    expect((await get('mia', 'claims/mine')).body.items).toEqual([]);
  });

  it('shows a claim and its receipts only to the person and to the cash desk (BU-14)', async () => {
    const id = await submitted('mia');
    const own = await details('mia', id);
    expect(own).toMatchObject({ status: 'submitted', amountCents: 6150, iban: IBAN, isOwn: true, canDecide: false, canDelete: true, project: 'Zeltlager', entryId: null });
    expect(own.items.map((item: { amountCents: number }) => item.amountCents)).toEqual([4890, 1260]);
    expect(own.items[1]).toMatchObject({ travel: { km: 42, rateCents: 30 }, receipt: null });
    expect((await get('mia', 'claims/options')).body.lastIban).toBe(IBAN);

    expect(await details('jo', id)).toMatchObject({ iban: IBAN, isOwn: false, canDecide: true, canDelete: false });
    expect(await details('vera', id)).toMatchObject({ iban: null, canDecide: false });
    expect((await get('ole', `claims/${id}/details`)).status).toBe(404);

    const file = `receipts/${own.items[0].receipt.id}/file`;
    expect((await get('mia', file)).status).toBe(200);
    expect((await get('jo', file)).status).toBe(200);
    expect((await get('ole', file)).status).toBe(404);

    expect((await get('mia', 'claims')).status).toBe(403);
    expect((await get('jo', 'claims')).body).toMatchObject({ items: [{ id, submittedBy: 'mia' }], counts: { open: 1, approved: 0 } });
    expect((await get('jo', 'nav-counts')).body).toMatchObject({ openClaims: 1, openReceipts: 0 });
    expect((await get('jo', 'overview')).body.openClaims).toBe(1);
    for (const action of ['approve', 'reject', 'withdraw-decision']) {
      expect((await post('mia', `claims/${id}/${action}`, {})).status, action).toBe(404);
      expect((await post('vera', `claims/${id}/${action}`, {})).status, action).toBe(403);
    }

    expect((await post('jo', `receipts/${own.items[0].receipt.id}/create-entry`, { accountId: accounts.youth })).body.code).toBe('receipt-of-claim');
    expect((await post('jo', `claims/${id}/delete`)).status).toBe(404);
    const before = await storedFiles();
    expect((await post('mia', `claims/${id}/delete`)).status).toBe(204);
    expect(await storedFiles()).toBe(before - 1);
    expect((await get('mia', `claims/${id}/details`)).status).toBe(404);
  });

  it('offers the IBAN of the own member profile and never changes it (BU-20)', async () => {
    const other = 'GB82WEST12345698765432';
    expect((await get('mia', 'claims/options')).body.profileIban).toBeNull();
    const memberId = uuidv7();
    await testDb.db.insert(members).values({ id: memberId, memberNumber: 'C-1', firstName: 'Mia', lastName: 'Muster', accountUserId: ids.mia, iban: other });
    const id = await submitted('mia');
    expect((await get('mia', 'claims/options')).body).toMatchObject({ profileIban: other, lastIban: IBAN });
    for (const who of ['kim', 'jo', 'ole'] as const) expect(JSON.stringify((await get(who, 'claims/options')).body), who).not.toContain(other);
    expect(JSON.stringify(await details('jo', id))).not.toContain(other);
    expect((await testDb.db.select({ iban: members.iban }).from(members).where(eq(members.id, memberId)))[0].iban).toBe(other);
    await testDb.db.delete(members).where(eq(members.id, memberId));
    expect((await post('mia', `claims/${id}/delete`)).status).toBe(204);
  });

  it('turns an approved claim into a draft with receipts and calls it paid once posted (BU-15)', async () => {
    const id = await submitted('mia');
    expect((await approve('jo', id, { accountId: accounts.club })).status).toBe(403);
    expect((await approve('kim', id, { accountId: accounts.club })).status).toBe(404);
    expect((await approve('jo', id, { categories: [] })).status).toBe(400);
    const beforeApproval = await storedFiles();
    const results = await Promise.all([approve('jo', id), approve('kim', id)]);
    expect(results.map((result) => result.status).sort()).toEqual([201, 409]);
    expect(await storedFiles()).toBe(beforeApproval + 1);

    const { entryId } = await details('jo', id);
    const entry = (await get('jo', `entries/${entryId}/details`)).body;
    expect(entry).toMatchObject({ status: 'draft', amountCents: -6150, contact: 'mia', text: 'Zeltlager: Bastelmaterial', claim: { id, submittedBy: 'mia' } });
    expect(entry.splits).toEqual([expect.objectContaining({ amountCents: -6150, projectId: projects.camp, categoryId: categories.sheet })]);
    expect(entry.receipts.map((receipt: { kind: string }) => receipt.kind).sort()).toEqual(['own', 'upload']);
    expect(await details('mia', id)).toMatchObject({ status: 'approved', entryId: null, canDelete: false });
    expect((await post('mia', `claims/${id}/delete`)).body.code).toBe('claim-decided');

    expect((await post('jo', `entries/${entryId}/delete`)).body.code).toBe('entry-of-claim');
    expect((await post('jo', `entries/${entryId}/unlink-receipt`, { receiptId: entry.receipts[0].id })).body.code).toBe('receipt-of-claim');
    const { accountId, counterAccountId, bookedOn, text, contact, splits } = entry;
    expect((await post('jo', `entries/${entryId}/update-details`, { accountId, counterAccountId, bookedOn, text, contact, splits, amountCents: -1 })).body.code).toBe('entry-of-claim');

    expect((await post('jo', `claims/${id}/withdraw-decision`)).status).toBe(204);
    expect(await storedFiles()).toBe(beforeApproval);
    expect((await get('jo', `entries/${entryId}/details`)).status).toBe(404);
    expect(await details('mia', id)).toMatchObject({ status: 'submitted', decidedBy: null });

    const again = (await approve('jo', id)).body.id;
    expect((await post('jo', `entries/${again}/post`)).status).toBe(204);
    expect((await details('mia', id)).status).toBe('paid');
    expect((await post('jo', `claims/${id}/withdraw-decision`)).body.code).toBe('entry-posted');

    expect((await post('jo', `entries/${again}/reverse`, { bookedOn: today, reason: 'IBAN falsch' })).status).toBe(201);
    expect((await details('mia', id)).status).toBe('submitted');
    expect((await post('mia', `claims/${id}/delete`)).body.code).toBe('claim-decided');
    const third = (await approve('jo', id)).body.id;
    expect((await get('jo', `entries/${third}/details`)).body.receipts).toHaveLength(2);
  });

  it('books a waived claim as expense and donation without moving money (BU-16)', async () => {
    const balance = async () => (await get('jo', 'accounts')).body.items[0].balanceCents;
    const before = await balance();
    const id = await submitted('mia', meta({ waived: true }));
    expect((await details('jo', id)).iban).toBeNull();
    expect((await approve('jo', id)).body.errors).toEqual([{ path: '/body/donationCategoryId', code: 'invalid_value' }]);
    const entryId = (await approve('jo', id, { donationCategoryId: categories.donation })).body.id;
    const entry = (await get('jo', `entries/${entryId}/details`)).body;
    expect(entry.amountCents).toBe(0);
    expect(entry.splits.map((split: { amountCents: number }) => split.amountCents)).toEqual([-6150, 6150]);
    expect((await post('jo', `entries/${entryId}/post`)).status).toBe(204);
    expect((await details('mia', id)).status).toBe('donated');
    expect(await balance()).toBe(before);
    expect((await post('jo', `entries/${entryId}/reverse`, { bookedOn: today, reason: 'Doppelt' })).status).toBe(201);
  });

  it('takes an item without receipt only with a reason (BU-21)', async () => {
    const before = await storedFiles();
    for (const reason of ['  ', undefined]) {
      const reply = await submit('mia', meta({ items: [{ ...missing(today), reason: reason as string }] }), []);
      expect(reply.status).toBe(400);
      expect(reply.body.errors).toEqual([expect.objectContaining({ path: '/body/meta/items/0/reason' })]);
    }
    expect((await submit('mia', meta({ items: [missing(today)] }))).body.errors).toEqual([{ path: '/body/meta/items', code: 'count_mismatch' }]);
    expect(await storedFiles()).toBe(before);

    const id = await submitted('mia', meta({ items: [missing(today), ...meta().items] }));
    const { items, amountCents } = await details('jo', id);
    expect(amountCents).toBe(6500);
    expect(items[0]).toMatchObject({ text: 'Parkgebühr Stadthalle', amountCents: 350, missingReason: REASON, receipt: null, travel: null });
    expect(items[1]).toMatchObject({ text: 'Bastelbedarf Kunterbunt', missingReason: null, receipt: { fileName: 'bon.pdf' } });
    expect(items[2]).toMatchObject({ missingReason: null, receipt: null, travel: { km: 42 } });

    const row = { claimId: id, text: 'Direkt', spentOn: today, amountCents: 1 };
    const store = (position: number, proof: Partial<typeof accountingClaimItems.$inferInsert>) => testDb.db.insert(accountingClaimItems).values({ ...row, id: uuidv7(), position, ...proof });
    await expect(store(10, {})).rejects.toThrow();
    await expect(store(11, { km: 1, rateCents: 30, missingReason: REASON })).rejects.toThrow();
    expect((await post('mia', `claims/${id}/delete`)).status).toBe(204);
  });

  it('books items without receipt and names them in the statement (BU-21)', async () => {
    const id = await submitted('mia', meta({ items: [...meta().items, missing(today)] }));
    const [receipt, travel, lost] = (await details('jo', id)).items;
    const choices = [
      { itemId: receipt.id, categoryId: categories.sheet },
      { itemId: travel.id, categoryId: categories.rent },
      { itemId: lost.id, categoryId: categories.rent },
    ];
    const entryId = (await approve('jo', id, { categories: choices })).body.id;
    const entry = (await get('jo', `entries/${entryId}/details`)).body;
    expect(entry.amountCents).toBe(-6500);
    expect(entry.splits.map((split: { categoryId: string; amountCents: number }) => [split.categoryId, split.amountCents])).toEqual([
      [categories.sheet, -4890],
      [categories.rent, -1610],
    ]);
    const statement = entry.receipts.find((candidate: { kind: string }) => candidate.kind === 'own');
    const text = await pdfText((await get('jo', `receipts/${statement.id}/file`)).body);
    for (const part of [`Ohne Beleg: ${REASON}`, 'Parkgebühr Stadthalle', germanDate(today), '3,50', 'ist diese Auslagenerstattung der Eigenbeleg', '42 km', 'bon.pdf']) expect(text).toContain(part);
    expect((await post('jo', `entries/${entryId}/post`)).status).toBe(204);
    expect((await details('mia', id)).status).toBe('paid');
  });

  it('turns a waived item without receipt into a donation (BU-16, BU-21)', async () => {
    const id = await submitted('mia', meta({ waived: true, items: [missing(today)] }), []);
    const entryId = (await approve('jo', id, { donationCategoryId: categories.donation })).body.id;
    const entry = (await get('jo', `entries/${entryId}/details`)).body;
    expect(entry.amountCents).toBe(0);
    expect(entry.splits.map((split: { amountCents: number }) => split.amountCents)).toEqual([-350, 350]);
    expect(entry.receipts.map((candidate: { kind: string }) => candidate.kind)).toEqual(['own']);
    expect(await pdfText((await get('jo', `receipts/${entry.receipts[0].id}/file`)).body)).toContain('Der Betrag gilt als Spende.');
    expect((await post('jo', `entries/${entryId}/post`)).status).toBe(204);
    expect((await details('mia', id)).status).toBe('donated');
  });

  it('clears the IBAN some time after the payout and keeps a reversed claim payable (BU-17)', async () => {
    const clear = () => t.app.get(ClaimsService).clearIbans(today);
    const postedDaysAgo = (entryId: string, days: number) =>
      testDb.db.update(accountingEntries).set({ postedAt: new Date(`${addDays(today, -days)}T12:00:00Z`) }).where(eq(accountingEntries.id, entryId));
    const open = await submitted('mia');
    const id = await submitted('mia');
    const entryId = (await approve('jo', id)).body.id;
    await clear();
    expect(await details('jo', id)).toMatchObject({ status: 'approved', iban: IBAN, ibanMissing: false });

    expect((await post('jo', `entries/${entryId}/post`)).status).toBe(204);
    await postedDaysAgo(entryId, 90);
    await clear();
    expect((await details('mia', id)).iban).toBe(IBAN);
    await postedDaysAgo(entryId, 91);
    expect(await clear()).toBe(1);
    expect(await clear()).toBe(0);
    expect(await details('jo', id)).toMatchObject({ status: 'paid', iban: null, ibanMissing: false, amountCents: 6150 });
    expect((await details('mia', open)).iban).toBe(IBAN);

    expect((await post('jo', `entries/${entryId}/reverse`, { bookedOn: today, reason: 'Zurückgebucht' })).status).toBe(201);
    expect(await details('jo', id)).toMatchObject({ status: 'submitted', iban: null, ibanMissing: true, canDecide: true });
    expect((await details('mia', id)).ibanMissing).toBe(true);
    expect((await details('vera', id)).ibanMissing).toBe(false);
    const again = (await approve('jo', id)).body.id;
    expect((await details('jo', id)).ibanMissing).toBe(true);
    expect((await post('jo', `entries/${again}/post`)).status).toBe(204);
    expect(await details('jo', id)).toMatchObject({ status: 'paid', ibanMissing: false });
  });

  describe('donation certificate (BU-18)', () => {
    const party = { name: 'Mia Muster', street: 'Hauptstraße 5', postalCode: '12345', city: 'Talheim' };
    const club = { name: 'Musikverein Talheim e. V.', street: 'Am Bach 1', postalCode: '12345', city: 'Talheim' };
    const settings: DonationSettings = {
      ...EMPTY_DONATION_SETTINGS,
      issuer: club,
      notice: 'exemption',
      noticeOn: today,
      taxOffice: 'Talheim',
      taxNumber: '12/345/67890',
      assessmentPeriod: '2024',
      purposes: 'Kunst und Kultur',
      signer: 'Alex Beispiel',
    };
    const save = async (change: Partial<DonationSettings> = {}) => post('sam', 'settings/update-donations', { ...settings, ...change });
    const donated = async (who: Who): Promise<{ id: string; entryId: string }> => {
      const id = await submitted(who, meta({ waived: true, projectId: null }));
      const entryId = (await approve('jo', id, { donationCategoryId: categories.donation })).body.id;
      expect((await post('jo', `entries/${entryId}/post`)).status).toBe(204);
      return { id, entryId };
    };
    const certify = (who: Who, id: string, body: Record<string, unknown> = {}) => post(who, `claims/${id}/donation-certificates/create`, { donor: party, replacesId: null, ...body });

    it('keeps the settings to those who may change them and checks them', async () => {
      expect((await post('kim', 'settings/update-donations', settings)).status).toBe(403);
      expect((await get('sam', 'settings')).body).toMatchObject({ donations: EMPTY_DONATION_SETTINGS, legalIssuer: null, today });
      expect((await save({ noticeOn: '2999-01-01' })).body.errors).toEqual([{ path: '/body/noticeOn', code: 'date_in_future' }]);
      expect((await save({ issuer: { ...club, city: 'Łódź' } })).body.errors).toEqual([{ path: '/body/issuer/city', code: 'unprintable' }]);
      expect((await get('sam', 'settings')).body.donations).toEqual(EMPTY_DONATION_SETTINGS);
    });

    it('creates one certificate per donation and only with valid settings', async () => {
      const { id, entryId } = await donated('mia');
      const draft = async () => (await get('jo', `claims/${id}/donation-certificates/draft`)).body;
      expect(await draft()).toEqual({ donor: { name: 'mia', street: null, postalCode: null, city: null }, amountCents: 6150, donatedOn: today, problems: ['issuer', 'notice', 'noticeOn', 'taxOffice', 'taxNumber', 'purposes', 'signer'], replaces: null });
      const before = await storedFiles();
      expect((await certify('jo', id)).body).toMatchObject({ code: 'donation-settings-incomplete', errors: expect.arrayContaining([{ path: '/settings/taxOffice', code: 'incomplete' }]) });
      expect((await save({ noticeOn: '2019-01-01' })).status).toBe(204);
      expect((await draft()).problems).toEqual(['expired']);
      expect((await certify('jo', id)).body.code).toBe('donation-notice-expired');
      expect((await save()).status).toBe(204);

      await testDb.db.insert(members).values({ id: uuidv7(), memberNumber: '1', firstName: 'Mia', lastName: 'Muster', street: party.street, postalCode: party.postalCode, city: party.city, accountUserId: ids.mia });
      expect(await draft()).toMatchObject({ donor: party, problems: [] });

      for (const [who, status] of [['mia', 404], ['vera', 403], ['ole', 404], ['sam', 404]] as const) {
        expect((await certify(who, id)).status, who).toBe(status);
        expect((await get(who, `claims/${id}/donation-certificates/draft`)).status, who).toBe(status);
      }
      expect((await certify('jo', id, { donor: { ...party, street: ' ' } })).body.errors[0].path).toBe('/body/donor/street');
      expect((await certify('jo', id, { donor: { ...party, name: 'Łucja' } })).body.errors).toEqual([{ path: '/body/donor/name', code: 'unprintable' }]);
      expect(await storedFiles()).toBe(before);

      const results = await Promise.all([certify('jo', id), certify('kim', id)]);
      expect(results.map((result) => result.status).sort()).toEqual([201, 409]);
      expect(results.find((result) => result.status === 409)?.body.code).toBe('donation-certificate-exists');
      expect(await storedFiles()).toBe(before + 1);

      const first = results.find((result) => result.status === 201)?.body.id;
      expect((await details('jo', id)).certificates).toEqual([{ id: first, fileName: 'Zuwendungsbestätigung Mia Muster.pdf', mime: 'application/pdf', issuedOn: today, valid: true }]);
      const text = await pdfText((await get('mia', `receipts/${first}/file`)).body);
      expect(text).toContain('Musikverein Talheim e. V.');
      expect(text).toContain('X einundsechzig Euro und fünfzig Cent X');
      expect((await get('ole', `receipts/${first}/file`)).status).toBe(404);
      expect((await details('mia', id)).canCertify).toBe(false);

      const entry = (await get('jo', `entries/${entryId}/details`)).body;
      expect(entry.claim.certified).toBe(true);
      expect(entry.receipts.map((receipt: { id: string }) => receipt.id)).toContain(first);
      expect((await get('kim', 'nav-counts')).body.openReceipts).toBe(0);
      expect((await post('jo', `receipts/${first}/delete`)).status).toBe(409);
      expect((await post('jo', `receipts/${first}/create-entry`, { accountId: accounts.youth })).status).toBe(409);

      expect((await draft()).replaces).toEqual({ id: first, issuedOn: today });
      const second = (await certify('jo', id, { replacesId: first })).body.id;
      expect((await details('jo', id)).certificates.map((certificate: { id: string; valid: boolean }) => [certificate.id, certificate.valid])).toEqual([[second, true], [first, false]]);

      expect((await post('jo', `entries/${entryId}/reverse`, { bookedOn: today, reason: 'Doppelt' })).status).toBe(201);
      const reversed = await details('mia', id);
      expect(reversed).toMatchObject({ status: 'submitted', canDelete: false });
      expect(reversed.certificates.every((certificate: { valid: boolean }) => !certificate.valid)).toBe(true);
      expect((await post('mia', `claims/${id}/delete`)).body.code).toBe('claim-decided');
      expect((await certify('jo', id)).body.code).toBe('claim-not-donated');

      const again = (await approve('jo', id, { donationCategoryId: categories.donation })).body.id;
      expect((await certify('jo', id)).body.code).toBe('claim-not-donated');
      await post('jo', `entries/${again}/post`);
      expect((await certify('jo', id)).status).toBe(201);
    });

    it('refuses paid claims and takes name and address from the imprint', async () => {
      const paid = await submitted('mia');
      const entryId = (await approve('jo', paid)).body.id;
      await post('jo', `entries/${entryId}/post`);
      expect((await certify('jo', paid)).body.code).toBe('claim-not-donated');

      const address = { street: 'Lindenweg 2', postalCode: '12345', city: 'Talheim' };
      const imprintData = { legalName: 'Musikverein Impressum e. V.', address, representatives: [], email: null, phone: null, isRegistered: false, registerCourt: null, registerNumber: null, vatId: null, contentResponsible: null };
      await testDb.db.insert(legalData).values({ id: 1, imprintData, privacyData: {} });
      expect((await get('sam', 'settings')).body.legalIssuer).toEqual({ name: 'Musikverein Impressum e. V.', ...address });
      const { id } = await donated('mia');
      const certificate = (await certify('jo', id)).body.id;
      expect(await pdfText((await get('jo', `receipts/${certificate}/file`)).body)).toContain('Musikverein Impressum e. V. Lindenweg 2');
    });
  });

  it('rejects with a reason and lets nobody decide the own claim (BU-15)', async () => {
    const own = await submitted('jo');
    expect((await details('jo', own)).canDecide).toBe(false);
    expect((await approve('jo', own)).body.code).toBe('own-claim');
    expect((await post('jo', `claims/${own}/reject`, { reason: 'x' })).body.code).toBe('own-claim');
    expect((await post('kim', `claims/${own}/reject`, { reason: ' ' })).status).toBe(400);
    expect((await post('kim', `claims/${own}/reject`, { reason: 'Der Bon ist unlesbar.' })).status).toBe(204);
    expect(await details('jo', own)).toMatchObject({ status: 'rejected', rejectReason: 'Der Bon ist unlesbar.', decidedBy: 'kim', iban: null, canDelete: true });
    expect((await approve('kim', own)).body.code).toBe('claim-decided');
    expect((await post('jo', `claims/${own}/delete`)).status).toBe(204);
  });
});
