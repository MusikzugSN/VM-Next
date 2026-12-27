import { Logger } from '@nestjs/common';
import { MulterModule } from '@nestjs/platform-express';
import type { CreateClaimMeta } from '@vm-web/shared';
import { eq } from 'drizzle-orm';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EnsembleResolvers } from '../access/ensemble-resolvers';
import { ensureUploadTempDir } from '../common/files/upload-temp';
import { todayIn } from '../common/time/today';
import { accountingCategories, accountingSettings, clubSettings, users } from '../db/schema';
import { MAIL_TRANSPORT, MailService } from '../mail/mail.service';
import type { MailMessage } from '../mail/smtp-client';
import { DocumentService } from '../members-core/documents/document.service';
import { SeedService } from '../seed/seed.service';
import { ClubSettingsRepository } from '../settings/club-settings.repository';
import { FILE_STORAGE } from '../storage/file-storage';
import { FsFileStorage } from '../storage/fs-file-storage';
import { LibraryBuilder } from '../testing/library-builder';
import { createTestApp, type TestApp } from '../testing/test-app';
import { createTestDatabase, TEST_DATABASE_URL, type TestDatabase } from '../testing/test-database';
import { ACCOUNTING_CONTROLLERS, ACCOUNTING_PROVIDERS } from './accounting.providers';
import { AccountsRepository } from './accounts.repository';
import { ClaimMailsService } from './claim-mails.service';
import { ClaimsRepository } from './claims.repository';
import { EntriesRepository } from './entries.repository';

const TIMEZONE = 'Europe/Berlin';
const IBAN = 'DE89370400440532013000';
type Who = 'kim' | 'jo' | 'gus' | 'nele' | 'vera' | 'olga' | 'mia' | 'ada';

describe.skipIf(!TEST_DATABASE_URL)('E-Mails zu Erstattungen (TEST_DATABASE_URL)', () => {
  let testDb: TestDatabase;
  let t: TestApp;
  let storageDir: string;
  let transport: (message: MailMessage) => Promise<void>;
  let accountId: string;
  let categoryId: string;
  let donationCategoryId: string;
  const config: Record<string, unknown> = { APP_TIMEZONE: TIMEZONE, PUBLIC_BASE_URL: 'https://vm.example.org/', MAIL_FROM: 'Musikverein <vm@example.org>' };
  const mails: MailMessage[] = [];
  const today = todayIn(TIMEZONE);
  const ens = {} as Record<'root' | 'youth' | 'choir', string>;
  const ids = {} as Record<Who, string>;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  type Reply = { status: number; body: any };
  const send = async (who: Who, path: string, init: RequestInit = {}): Promise<Reply> => {
    const res = await fetch(`${t.baseUrl}/accounting/${path}`, { ...init, headers: { ...(init.headers as Record<string, string>), ...(await t.loginAs({ userId: ids[who] })) } });
    return { status: res.status, body: res.headers.get('content-type')?.includes('json') ? await res.json() : null };
  };
  const post = (who: Who, path: string, body: unknown = {}) => send(who, path, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } });
  const taken = async (): Promise<MailMessage[]> => {
    await t.app.get(ClaimMailsService).settled();
    return mails.splice(0);
  };
  const recipients = (sent: MailMessage[]) => sent.map((mail) => mail.to.split('@')[0]).sort();
  const submit = async (who: Who, change: Partial<CreateClaimMeta> = {}): Promise<string> => {
    const meta: CreateClaimMeta = { title: 'Fahrt zum Zeltlager', ensembleId: ens.youth, projectId: null, iban: IBAN, waived: false, items: [{ kind: 'travel', text: 'Fahrt', spentOn: today, km: 205 }], ...change };
    const form = new FormData();
    form.append('meta', JSON.stringify(meta));
    const { status, body } = await send(who, 'claims/create', { method: 'POST', body: form });
    expect(status).toBe(201);
    return body.id;
  };
  const approve = async (who: Who, id: string, waived = false): Promise<string> => {
    const { items } = (await send(who, `claims/${id}/details`)).body;
    const { status, body } = await post(who, `claims/${id}/approve`, { accountId, bookedOn: today, categories: [{ itemId: items[0].id, categoryId }], donationCategoryId: waived ? donationCategoryId : null });
    expect(status).toBe(201);
    return body.id;
  };

  beforeAll(async () => {
    testDb = await createTestDatabase('claim_mails');
    storageDir = await mkdtemp(join(tmpdir(), 'vmweb-claim-mails-'));
    const storage = new FsFileStorage(storageDir);
    await storage.init();
    const b = new LibraryBuilder(testDb.db);
    ens.root = await b.ensemble('Verein', null);
    ens.youth = await b.ensemble('Jugendorchester', ens.root);
    ens.choir = await b.ensemble('Chor', ens.root);
    await testDb.db.insert(clubSettings).values({ clubName: 'Musikverein Talheim' });
    const people: [Who, keyof typeof ens, Parameters<LibraryBuilder['role']>[1], Parameters<LibraryBuilder['user']>[1]?][] = [
      ['kim', 'root', ['accounting.book']],
      ['jo', 'youth', ['accounting.book']],
      ['gus', 'youth', ['accounting.book'], { blocked: true }],
      ['nele', 'youth', ['accounting.book']],
      ['vera', 'youth', ['accounting.view']],
      ['olga', 'choir', ['accounting.book']],
      ['mia', 'youth', ['sheet.upload']],
    ];
    for (const [who, ensemble, permissions, options] of people) {
      ids[who] = await b.user(who, options);
      await b.member(ids[who], ens[ensemble], await b.role(`Rolle ${who}`, permissions));
    }
    ids.ada = await b.user('ada', { isAdmin: true });
    await testDb.db.update(users).set({ email: null }).where(eq(users.id, ids.nele));
    await new SeedService(testDb.db).runAccountingSeed();
    const categoryOf = async (name: string) => (await testDb.db.select().from(accountingCategories).where(eq(accountingCategories.name, name)))[0].id;
    categoryId = await categoryOf('Noten');
    donationCategoryId = await categoryOf('Spenden');

    t = await createTestApp(
      {
        imports: [MulterModule.register({ dest: ensureUploadTempDir() })],
        controllers: ACCOUNTING_CONTROLLERS,
        providers: [...ACCOUNTING_PROVIDERS, DocumentService, ClubSettingsRepository, MailService, { provide: MAIL_TRANSPORT, useValue: (message: MailMessage) => transport(message) }],
      },
      { database: testDb.db, providers: [{ provide: FILE_STORAGE, useValue: storage }], config },
    );
    const resolvers = t.app.get(EnsembleResolvers);
    resolvers.register('accounting-account', (id) => t.app.get(AccountsRepository).ensembleOf(id));
    resolvers.register('accounting-entry', (id) => t.app.get(EntriesRepository).ensembleOf(id));
    resolvers.register('accounting-claim', (id) => t.app.get(ClaimsRepository).ensembleOf(id));
    await post('kim', 'accounts/create', { type: 'bank', iban: null, openingCents: 100_000, openingOn: `${today.slice(0, 4)}-01-01`, warnNegative: true, name: 'Jugendkasse', ensembleId: ens.youth, numberPrefix: 'JK-' });
    accountId = (await send('kim', 'accounts')).body.items[0].id;
  });

  beforeEach(() => {
    mails.length = 0;
    transport = async (message) => void mails.push(message);
  });

  afterEach(() => vi.restoreAllMocks());

  afterAll(async () => {
    await t?.close();
    await testDb?.close();
    if (storageDir) await rm(storageDir, { recursive: true, force: true });
  });

  it('tells everyone who may book there about a new claim, but no blocked person (BU-19)', async () => {
    const id = await submit('mia');
    const sent = await taken();
    expect(recipients(sent)).toEqual(['ada', 'jo', 'kim']);
    const mail = sent.find((candidate) => candidate.to === 'jo@example.org') as MailMessage;
    expect(mail.subject).toBe('Neue Erstattung wartet auf die Kasse');
    for (const part of ['Hallo jo,', 'mia hat bei der Kasse „Jugendorchester“', 'Fahrt zum Zeltlager', '61,50 €', `https://vm.example.org/accounting/claims/${id}`, 'Musikverein Talheim']) expect(mail.text).toContain(part);
    expect(mail.text).not.toContain('DE89');
  });

  it('does not tell the submitting person about the own claim (BU-19)', async () => {
    await submit('jo');
    expect(recipients(await taken())).toEqual(['ada', 'kim']);
  });

  it('tells the submitting person about approval and payment, but not about withdrawal and reversal (BU-19)', async () => {
    const id = await submit('mia');
    await taken();
    const entryId = await approve('jo', id);
    const [approved, ...others] = await taken();
    expect(others).toEqual([]);
    expect(approved).toMatchObject({ to: 'mia@example.org', subject: 'Deine Erstattung ist angenommen' });
    expect(approved.text).toContain(`https://vm.example.org/me/claims/${id}`);

    expect((await post('jo', `claims/${id}/withdraw-decision`)).status).toBe(204);
    expect(await taken()).toEqual([]);
    expect((await post('jo', `entries/${entryId}/post`)).status).toBe(404);

    const again = await approve('jo', id);
    await taken();
    expect((await post('jo', `entries/${again}/post`)).status).toBe(204);
    const paid = await taken();
    expect(paid).toEqual([expect.objectContaining({ to: 'mia@example.org', subject: 'Deine Erstattung ist ausgezahlt' })]);
    for (const { text } of [approved, ...paid]) expect(text).not.toContain('DE89');

    expect((await post('jo', `entries/${again}/reverse`, { bookedOn: today, reason: 'Doppelt' })).status).toBe(201);
    expect(await taken()).toEqual([]);
  });

  it('calls a waived claim a donation (BU-16, BU-19)', async () => {
    const id = await submit('mia', { waived: true, iban: null });
    expect((await taken())[0].text).toContain('mia verzichtet auf das Geld');
    const entryId = await approve('jo', id, true);
    expect((await taken())[0].text).toContain('als Spende');
    await post('jo', `entries/${entryId}/post`);
    expect((await taken()).map((mail) => mail.subject)).toEqual(['Deine Spende ist gebucht']);
  });

  it('gives the reason of a rejection on one line and removes any IBAN (BU-19)', async () => {
    const id = await submit('mia', { title: 'Fahrt\r\nBcc: x@example.org\nBetrag: 1.000,00 €' });
    const [forCash] = await taken();
    expect(forCash.text).toContain('\nZweck: Fahrt Bcc: x@example.org Betrag: 1.000,00 €\n');
    expect(forCash.subject).not.toContain('Bcc');
    expect((await post('jo', `claims/${id}/reject`, { reason: 'Die IBAN DE89 3704 0044 0532 0130 00 gehört\nnicht dir.' })).status).toBe(204);
    const [mail] = await taken();
    expect(mail).toMatchObject({ to: 'mia@example.org', subject: 'Deine Erstattung ist abgelehnt' });
    expect(mail.text).toContain('\nGrund: Die IBAN [IBAN entfernt] gehört nicht dir.\n');
  });

  it('skips a person who posts the own claim and a blocked submitter (BU-19)', async () => {
    const own = await submit('jo');
    const ownEntry = await approve('kim', own);
    await taken();
    expect((await post('jo', `entries/${ownEntry}/post`)).status).toBe(204);
    expect(await taken()).toEqual([]);

    const id = await submit('mia');
    await taken();
    await testDb.db.update(users).set({ status: 'blocked' }).where(eq(users.id, ids.mia));
    await approve('jo', id);
    expect(await taken()).toEqual([]);
    await testDb.db.update(users).set({ status: 'active' }).where(eq(users.id, ids.mia));
  });

  it('answers before the mail server does and keeps the claim when it fails (BU-19)', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    let fail: () => void = () => undefined;
    const broken = new Promise<void>((_, reject) => (fail = () => reject(new Error('550 no such user jo@example.org'))));
    transport = () => broken;
    const id = await submit('mia');
    expect((await post('jo', `claims/${id}/reject`, { reason: 'Der Zweck fehlt.' })).status).toBe(204);
    fail();
    await taken();
    expect((await send('mia', `claims/${id}/details`)).body.status).toBe('rejected');
    const logged = JSON.stringify(warn.mock.calls);
    expect(logged).toContain('550');
    for (const secret of ['jo@', 'mia', IBAN, 'Zeltlager']) expect(logged).not.toContain(secret);
  });

  it('sends nothing when the club switched the mails off or mail is not configured (BU-19)', async () => {
    const tax = { smallBusiness: true, businessLimitCents: 5_000_000, businessWarnCents: 4_500_000, mileageRateCents: 30, claimIbanDays: 90 };
    expect((await post('jo', 'settings/update-tax', { ...tax, claimMails: false })).status).toBe(403);
    expect((await post('ada', 'settings/update-tax', { ...tax, claimMails: false })).status).toBe(204);
    expect((await send('ada', 'settings')).body.tax.claimMails).toBe(false);
    await submit('mia');
    expect(await taken()).toEqual([]);
    await testDb.db.update(accountingSettings).set({ claimMails: true });

    vi.spyOn(t.app.get(MailService), 'configured').mockReturnValue(false);
    await submit('mia');
    expect(await taken()).toEqual([]);
  });
});
