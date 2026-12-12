import { createHash } from 'node:crypto';
import { EMPTY_RECIPIENT_FILTER, type RecipientFilter } from '@vm-web/shared';
import { and, eq } from 'drizzle-orm';
import { uuidv7 } from '../common/ids/uuid-v7';
import { todayIn } from '../common/time/today';
import { auditEntries, clubSettings, users, mailSendRecipients, memberConsents, memberEnsembles, memberRelations, members, memberStatusHistory } from '../db/schema';
import { MAIL_TRANSPORT } from '../mail/mail.service';
import type { MailMessage } from '../mail/smtp-client';
import { ConsentRepository } from '../members-core/consents/consent.repository';
import { LibraryBuilder } from '../testing/library-builder';
import { MEMBER_TEST_PROVIDERS, registerMemberResolver } from '../testing/member-providers';
import { createTestApp, type TestApp } from '../testing/test-app';
import { createTestDatabase, TEST_DATABASE_URL, type TestDatabase } from '../testing/test-database';
import { MailingController } from './mailing.controller';
import { MailingRepository } from './mailing.repository';
import { MailingService } from './mailing.service';
import { UnsubscribeLimiter } from './unsubscribe-limiter';

const TIMEZONE = 'Europe/Berlin';
type Who = 'rita' | 'mia' | 'yuna' | 'ada';

describe.skipIf(!TEST_DATABASE_URL)('Empfängerlisten und E-Mail (TEST_DATABASE_URL)', () => {
  let testDb: TestDatabase;
  let t: TestApp;
  let emailType = '';
  const mails: MailMessage[] = [];
  let failNext = 0;
  const today = todayIn(TIMEZONE);
  const year = Number(today.slice(0, 4));
  const ens = {} as Record<'root' | 'orchestra' | 'youth', string>;
  const ids = {} as Record<Who, string>;
  const m = {} as Record<'anna' | 'ben' | 'clara' | 'dirk' | 'yvo', string>;
  const filter = (extra: Partial<RecipientFilter> = {}): RecipientFilter => ({ ...EMPTY_RECIPIENT_FILTER, ...extra });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const api = async (who: Who | null, path: string, body?: unknown): Promise<{ status: number; body: any; type: string | null }> => {
    const headers: Record<string, string> = who ? await t.loginAs({ userId: ids[who] }) : {};
    const init: RequestInit = { headers };
    if (body !== undefined) {
      init.method = 'POST';
      headers['content-type'] = 'application/json';
      init.body = JSON.stringify(body);
    }
    const res = await fetch(`${t.baseUrl}/${path}`, init);
    const type = res.headers.get('content-type');
    if (type?.includes('json')) return { status: res.status, body: await res.json(), type };
    return { status: res.status, body: (await res.arrayBuffer()).byteLength, type };
  };

  const insertMember = async (firstName: string, ensembleIds: string[], extra: Partial<typeof members.$inferInsert> = {}, status = 'active') => {
    const id = uuidv7();
    await testDb.db.insert(members).values({ id, memberNumber: `V-${firstName}`, firstName, lastName: 'Verteiler', birthDate: '1980-05-05', email: `${firstName.toLowerCase()}@example.org`, ...extra });
    for (const ensembleId of ensembleIds) await testDb.db.insert(memberEnsembles).values({ id: uuidv7(), memberId: id, ensembleId, validFrom: '2000-01-01' });
    await testDb.db.insert(memberStatusHistory).values({ id: uuidv7(), memberId: id, statusKey: status, validFrom: '2010-01-01' });
    return id;
  };

  const grant = (memberId: string) => t.app.get(ConsentRepository).record({ memberId, consentTypeId: emailType, decision: 'granted', form: 'paper', decidedOn: '2020-01-01', grantedByName: null, recordedBy: null });

  beforeAll(async () => {
    testDb = await createTestDatabase('mailing');
    const b = new LibraryBuilder(testDb.db);
    ens.root = await b.ensemble('Verein', null);
    ens.orchestra = await b.ensemble('Hauptorchester', ens.root);
    ens.youth = await b.ensemble('Jugendorchester', ens.root);
    await testDb.db.insert(clubSettings).values({ clubName: 'Musikverein Talheim' });
    ids.rita = await b.user('Rita');
    ids.mia = await b.user('Mia');
    ids.yuna = await b.user('Yuna');
    ids.ada = await b.user('Ada', { isAdmin: true });
    await b.member(ids.rita, ens.orchestra, await b.role('Verteiler', ['member.read', 'member.reports']));
    await b.member(ids.mia, ens.youth, await b.role('Versand', ['member.read', 'member.reports']));
    await b.member(ids.yuna, ens.youth, await b.role('Lesen', ['member.read']));

    m.anna = await insertMember('Anna', [ens.orchestra], { gender: 'female' });
    m.ben = await insertMember('Ben', [ens.orchestra], { gender: 'male', email: null });
    m.clara = await insertMember('Clara', [ens.orchestra], {}, 'passive');
    m.dirk = await insertMember('Dirk', [ens.youth], { gender: 'male' });
    m.yvo = await insertMember('Yvo', [ens.youth], { birthDate: `${year - 10}-03-03`, email: null });
    await testDb.db.insert(memberRelations).values({ id: uuidv7(), memberId: m.yvo, guardianMemberId: m.dirk });

    t = await createTestApp(
      { controllers: [MailingController], providers: [...MEMBER_TEST_PROVIDERS, MailingService, MailingRepository, UnsubscribeLimiter] },
      {
        database: testDb.db,
        config: { APP_TIMEZONE: TIMEZONE, PUBLIC_BASE_URL: 'https://vm.example.org', MAIL_FROM: 'Musikverein <vm@example.org>' },
        providers: [
          {
            provide: MAIL_TRANSPORT,
            useValue: async (message: MailMessage) => {
              if (failNext > 0) {
                failNext--;
                throw new Error('server busy');
              }
              mails.push(message);
            },
          },
        ],
      },
    );
    registerMemberResolver(t);
    emailType = await t.app.get(ConsentRepository).createType({ name: 'E-Mail-Versand', effects: ['email'], text: 'Mails erlaubt.', validFrom: '2000-01-01' });
    await grant(m.anna);
    await grant(m.dirk);
    await grant(m.yvo);
  });

  afterAll(async () => {
    await t?.close();
    await testDb?.close();
  });

  it('offers filters only with member.reports (V-44)', async () => {
    expect((await api('yuna', 'mailing/filter-options')).status).toBe(403);
    const options = (await api('rita', 'mailing/filter-options')).body;
    expect(options).toMatchObject({ mailConfigured: true, ensembles: [{ id: ens.orchestra }] });
    expect(options.statuses.map((s: { key: string }) => s.key)).not.toContain('exited');
  });

  it('resolves recipients within the own ensembles and explains who is left out (V-44, V-21)', async () => {
    const result = (await api('rita', 'mailing/recipients/resolve', { filter: filter(), necessary: false })).body;
    expect(result.complete).toBe(false);
    expect(result.recipients.map((r: { email: string }) => r.email)).toEqual(['anna@example.org']);
    expect(result.excluded.map((e: { member: { id: string }; reason: string }) => [e.member.id, e.reason]).sort()).toEqual(
      [
        [m.ben, 'no-consent'],
        [m.clara, 'no-consent'],
      ].sort(),
    );
    const necessary = (await api('rita', 'mailing/recipients/resolve', { filter: filter(), necessary: true })).body;
    expect(necessary.recipients.map((r: { email: string }) => r.email).sort()).toEqual(['anna@example.org', 'clara@example.org']);
    expect(necessary.excluded).toEqual([{ member: { id: m.ben, name: 'Ben Verteiler' }, reason: 'no-email' }]);
    expect((await api('rita', 'mailing/recipients/resolve', { filter: filter({ statusKeys: ['passive'] }), necessary: true })).body.recipients).toHaveLength(1);
  });

  it('reaches guardians of the youth and names the child (V-44)', async () => {
    const result = (await api('mia', 'mailing/recipients/resolve', { filter: filter({ ensembleIds: [ens.youth], maxAge: 17, target: 'guardians' }), necessary: false })).body;
    expect(result.recipients).toEqual([{ email: 'dirk@example.org', name: 'Dirk Verteiler', via: 'guardian', forNames: ['Yvo'] }]);
    const both = (await api('mia', 'mailing/recipients/resolve', { filter: filter({ ensembleIds: [ens.youth], target: 'both' }), necessary: false })).body;
    expect(both.recipients).toEqual([{ email: 'dirk@example.org', name: 'Dirk Verteiler', via: 'member', forNames: ['Yvo'] }]);
  });

  it('exports the list as XLSX and saves filters under a name (V-44)', async () => {
    const xlsx = await api('rita', 'mailing/recipients/export', { filter: filter(), necessary: false });
    expect(xlsx).toMatchObject({ status: 200, type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const saved = await api('rita', 'mailing/lists/save', { name: 'Passive', filter: filter({ statusKeys: ['passive'] }) });
    expect(saved.body.items).toMatchObject([{ name: 'Passive', updatedBy: 'Rita', filter: { statusKeys: ['passive'] } }]);
    const overwritten = await api('rita', 'mailing/lists/save', { name: 'Passive', filter: filter({ statusKeys: ['active'] }) });
    expect(overwritten.body.items).toMatchObject([{ filter: { statusKeys: ['active'] } }]);
    expect((await api('rita', `mailing/lists/${overwritten.body.items[0].id}/delete`, {})).body.items).toEqual([]);
  });

  it('keeps templates for people with member.reports and checks placeholders (V-45)', async () => {
    expect((await api('yuna', 'mailing/templates')).status).toBe(403);
    expect((await api('yuna', 'mailing/history')).status).toBe(403);
    expect((await api('rita', 'mailing/templates')).status).toBe(200);
    const saved = await api('mia', 'mailing/templates/save', { id: null, name: 'Probe', subject: 'Probe für {kind_vorname}', body: '{anrede},\nbitte melde {kind_vorname} an.', necessary: false });
    expect(saved.body.items).toMatchObject([{ name: 'Probe', necessary: false }]);
    expect((await api('mia', 'mailing/templates/save', { id: null, name: 'probe', subject: 'x', body: 'y', necessary: false })).body.code).toBe('name-taken');
    expect((await api('mia', 'mailing/templates/save', { id: null, name: 'Neu', subject: 'x', body: 'Hallo {name}', necessary: false })).body).toMatchObject({ code: 'validation-failed', errors: [{ path: '/body/body', code: 'unknown_placeholder' }] });
  });

  it('sends a test mail to the own address', async () => {
    mails.length = 0;
    expect((await api('mia', 'mailing/test', { subject: 'Hallo {vorname}', body: '{anrede}!', necessary: true })).body).toEqual({ sentTo: 'mia@example.org' });
    expect(mails).toMatchObject([{ to: 'mia@example.org', subject: '[Test] Hallo Mia', text: 'Hallo Mia!' }]);
    await testDb.db.update(users).set({ email: null }).where(eq(users.id, ids.ada));
    expect((await api('ada', 'mailing/test', { subject: 'x', body: 'y', necessary: true })).body.code).toBe('mail-no-address');
  });

  it('queues a send, fills placeholders, retries and logs every recipient (V-45)', async () => {
    mails.length = 0;
    await testDb.db.delete(auditEntries);
    failNext = 1;
    const sent = await api('mia', 'mailing/send', { filter: filter({ ensembleIds: [ens.youth], maxAge: 17, target: 'guardians' }), listId: null, subject: 'Probe für {kind_vorname}', body: '{anrede},\nbitte melde {kind_vorname} an.', necessary: false });
    expect(sent.body.recipients).toBe(1);
    const service = t.app.get(MailingService);
    await service.processQueue();
    expect(mails).toHaveLength(0);
    await service.processQueue();
    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({ to: 'dirk@example.org', subject: 'Probe für Yvo' });
    expect(mails[0].text).toMatch(/^Lieber Dirk,\nbitte melde Yvo an\.\n\n--\n.*Musikverein Talheim.*https:\/\/vm\.example\.org\/abbestellen\/[A-Za-z0-9_-]{32}$/s);
    const [row] = await testDb.db.select().from(mailSendRecipients);
    expect(row).toMatchObject({ state: 'sent', attempts: 2, pendingToken: null });
    const logged = await testDb.db.select().from(auditEntries).where(and(eq(auditEntries.kind, 'mail'), eq(auditEntries.block, 'mailing')));
    expect(logged.map((e) => [e.memberId, e.newValue])).toEqual([[m.yvo, 'Probe für {kind_vorname}']]);
    const history = (await api('mia', 'mailing/history')).body.items;
    expect(history).toMatchObject([{ by: 'Mia', subject: 'Probe für {kind_vorname}', recipients: 1, sent: 1, failed: 0, state: 'done' }]);
  });

  it('refuses to send without recipients and lets nobody send without member.reports', async () => {
    expect((await api('mia', 'mailing/send', { filter: filter({ ensembleIds: [ens.orchestra] }), listId: null, subject: 'x', body: 'y', necessary: true })).body).toMatchObject({ errors: [{ path: '/body/filter', code: 'too_small' }] });
    expect((await api('yuna', 'mailing/send', { filter: filter(), listId: null, subject: 'x', body: 'y', necessary: true })).status).toBe(403);
  });

  it('unsubscribes with the token from the mail and revokes the consent (V-45, V-24)', async () => {
    const token = /abbestellen\/([A-Za-z0-9_-]+)$/.exec(mails[0].text)?.[1] as string;
    expect((await api(null, 'mailing/unsubscribe', { token: 'x'.repeat(32) })).status).toBe(404);
    expect((await api(null, 'mailing/unsubscribe', { token })).body).toEqual({ unsubscribedOn: today });
    expect((await api(null, 'mailing/unsubscribe', { token })).status).toBe(200);
    expect(await testDb.db.select().from(mailSendRecipients).where(eq(mailSendRecipients.tokenHash, createHash('sha256').update(token).digest('hex')))).toMatchObject([{ unsubscribedAt: expect.any(Date) }]);
    const decisions = await testDb.db.select().from(memberConsents).where(and(eq(memberConsents.memberId, m.yvo), eq(memberConsents.decision, 'revoked')));
    expect(decisions).toHaveLength(1);
    const log = await testDb.db.select().from(auditEntries).where(and(eq(auditEntries.memberId, m.yvo), eq(auditEntries.userName, 'Abmeldelink')));
    expect(log).toHaveLength(1);
    expect((await api('mia', 'mailing/recipients/resolve', { filter: filter({ ensembleIds: [ens.youth], maxAge: 17, target: 'guardians' }), necessary: false })).body.excluded).toEqual([
      { member: { id: m.yvo, name: 'Yvo Verteiler' }, reason: 'no-consent' },
    ]);
  });

  it('leaves out invalid addresses and keeps the rest of a batch after a failure (V-44, V-45)', async () => {
    const kai = await insertMember('Kai', [ens.youth], { email: 'kai(at)example' });
    await grant(kai);
    const resolved = (await api('mia', 'mailing/recipients/resolve', { filter: filter({ ensembleIds: [ens.youth] }), necessary: true })).body;
    expect(resolved.excluded).toContainEqual({ member: { id: kai, name: 'Kai Verteiler' }, reason: 'invalid-email' });

    await insertMember('Lia', [ens.youth]);
    mails.length = 0;
    await testDb.db.delete(mailSendRecipients);
    failNext = 1;
    await api('mia', 'mailing/send', { filter: filter({ ensembleIds: [ens.youth], target: 'both' }), listId: null, subject: 'Zwei', body: 'Text', necessary: true });
    const service = t.app.get(MailingService);
    await service.processQueue();
    const afterFailure = await testDb.db.select().from(mailSendRecipients);
    expect(afterFailure.map((r) => [r.state, r.attempts]).sort()).toEqual([['pending', 0], ['pending', 1]].sort());
    await service.processQueue();
    expect((await testDb.db.select().from(mailSendRecipients)).every((r) => r.state === 'sent')).toBe(true);
  });

  it('anonymizes old recipients but keeps the counts (V-45)', async () => {
    expect(await t.app.get(MailingRepository).anonymizeBefore(new Date(Date.now() + 60_000))).toBeGreaterThan(0);
    const rows = await testDb.db.select().from(mailSendRecipients);
    expect(rows.every((r) => r.email === '' && r.memberIds.length === 0 && r.tokenHash === null)).toBe(true);
    expect((await api('mia', 'mailing/history')).body.items.find((h: { subject: string }) => h.subject === 'Zwei')).toMatchObject({ sent: 2, failed: 0 });
  });
});
