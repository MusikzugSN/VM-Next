import { addDays } from '@vm-web/shared';
import { eq } from 'drizzle-orm';
import { CACHE_SERVICE, type ICacheService } from '../cache/cache.service';
import { todayIn } from '../common/time/today';
import { applications, auditEntries, clubSettings, memberConsents, memberRelations, members, memberStatusHistory } from '../db/schema';
import { MAIL_TRANSPORT, MailService } from '../mail/mail.service';
import type { MailMessage } from '../mail/smtp-client';
import { JoinSettingsService } from '../member-settings/join-settings.service';
import { MemberSettingsController } from '../member-settings/member-settings.controller';
import { ConsentRepository } from '../members-core/consents/consent.repository';
import { MaintenanceService } from '../maintenance/maintenance.service';
import { RequestsController } from '../privacy/requests.controller';
import { LibraryBuilder } from '../testing/library-builder';
import { privacyTestProviders, registerMemberResolver } from '../testing/member-providers';
import { createTestApp, type TestApp } from '../testing/test-app';
import { createTestDatabase, TEST_DATABASE_URL, type TestDatabase } from '../testing/test-database';
import { ApplicationsController } from './applications.controller';
import { JoinController } from './join.controller';

const TIMEZONE = 'Europe/Berlin';
type Who = 'set' | 'clerk' | 'writer' | 'reader' | 'ada';

describe.skipIf(!TEST_DATABASE_URL)('Online-Aufnahme (TEST_DATABASE_URL)', () => {
  let testDb: TestDatabase;
  let t: TestApp;
  const mails: MailMessage[] = [];
  const today = todayIn(TIMEZONE);
  const year = Number(today.slice(0, 4));
  const ens = {} as Record<'root' | 'orchestra' | 'youth', string>;
  const ids = {} as Record<Who, string>;
  const types = {} as Record<'access' | 'photo' | 'list', string>;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const api = async (who: Who | null, path: string, body?: unknown): Promise<{ status: number; body: any }> => {
    const headers: Record<string, string> = who ? await t.loginAs({ userId: ids[who] }) : {};
    const init: RequestInit = { headers };
    if (body !== undefined) {
      init.method = 'POST';
      headers['content-type'] = 'application/json';
      init.body = JSON.stringify(body);
    }
    const res = await fetch(`${t.baseUrl}/${path}`, init);
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  };

  const resetLimit = async () => {
    const cache = t.app.get<ICacheService>(CACHE_SERVICE);
    for (const ip of ['127.0.0.1', '::1', '::ffff:127.0.0.1']) await cache.delete(`join:submit:${ip}`);
  };

  const tokenOf = (mail: MailMessage) => /\/aufnahme\/bestaetigen\/([A-Za-z0-9_-]+)/.exec(mail.text)?.[1] as string;

  const adult = () => ({
    firstName: 'Thomas',
    lastName: 'Engel',
    birthDate: `${year - 40}-01-01`,
    email: 'thomas@example.org',
    gender: null,
    phone: '0123',
    street: 'Weg 1',
    postalCode: '74388',
    city: 'Talheim',
    instrument: 'Tuba',
    modelKey: 'active',
    consents: [
      { consentTypeId: types.access, granted: true },
      { consentTypeId: types.photo, granted: false },
    ],
    guardian: null,
    statuteAccepted: true,
  });

  beforeAll(async () => {
    testDb = await createTestDatabase('join');
    const b = new LibraryBuilder(testDb.db);
    ens.root = await b.ensemble('Verein', null);
    ens.orchestra = await b.ensemble('Hauptorchester', ens.root);
    ens.youth = await b.ensemble('Jugendorchester', ens.root);
    await testDb.db.insert(clubSettings).values({ clubName: 'Musikverein Talheim' });
    ids.set = await b.user('Setzer');
    ids.clerk = await b.user('Clara');
    ids.writer = await b.user('Walter');
    ids.reader = await b.user('Rita');
    ids.ada = await b.user('Ada', { isAdmin: true });
    await b.member(ids.set, ens.root, await b.role('Einstellungen', ['member.settings']));
    await b.member(ids.clerk, ens.youth, await b.role('Anträge', ['member.applications', 'member.create', 'member.write']));
    await b.member(ids.writer, ens.orchestra, await b.role('Schreiben', ['member.write']));
    await b.member(ids.reader, ens.orchestra, await b.role('Lesen', ['member.read']));

    t = await createTestApp(
      {
        controllers: [MemberSettingsController, JoinController, ApplicationsController, RequestsController],
        providers: privacyTestProviders(async () => new Response(null, { status: 204 })),
      },
      {
        database: testDb.db,
        config: { APP_TIMEZONE: TIMEZONE, PUBLIC_BASE_URL: 'https://vm.example.org', MAIL_FROM: 'Musikverein <vm@example.org>' },
        providers: [{ provide: MAIL_TRANSPORT, useValue: async (message: MailMessage) => void mails.push(message) }],
      },
    );
    registerMemberResolver(t);
    const consents = t.app.get(ConsentRepository);
    types.access = await consents.createType({ name: 'Zugang zu VM-Web', effects: ['account-access'], text: 'Konto anlegen.', validFrom: '2020-01-01' });
    types.photo = await consents.createType({ name: 'Fotos', effects: ['photo-list'], text: 'Fotos zeigen.', validFrom: '2020-01-01' });
    types.list = await consents.createType({ name: 'Geburtstagsliste', effects: ['birthday-list'], text: 'Liste.', validFrom: '2020-01-01' });
  });

  afterAll(async () => {
    await t?.close();
    await testDb?.close();
  });

  describe('settings (V-31)', () => {
    it('is off by default and needs member.settings', async () => {
      expect((await api('writer', 'member-settings/join-settings')).status).toBe(403);
      const view = await api('set', 'member-settings/join-settings');
      expect(view.body).toMatchObject({ settings: { enabled: false }, mailConfigured: true, publicUrl: 'https://vm.example.org/aufnahme' });
      expect(view.body.models.map((m: { key: string }) => m.key)).toContain('youth');
      expect((await api(null, 'join/form')).status).toBe(404);
    });

    it('checks models, consents and the start status', async () => {
      const settings = { enabled: true, fields: { address: 'required', phone: 'optional', gender: 'hidden', instrument: 'optional' }, modelKeys: ['active', 'youth', 'nope'], consentTypeIds: [types.access, types.photo], startStatusKey: 'passive', confirmDays: 7 };
      expect((await api('set', 'member-settings/join-settings/save', settings)).body.errors[0].path).toBe('/body/modelKeys/2');
      const saved = await api('set', 'member-settings/join-settings/save', { ...settings, modelKeys: ['active', 'youth'] });
      expect(saved.body.settings).toMatchObject({ enabled: true, modelKeys: ['active', 'youth'], startStatusKey: 'passive' });
      const audit = await testDb.db.select().from(auditEntries).where(eq(auditEntries.block, 'join-settings'));
      expect(audit.length).toBeGreaterThan(0);
    });
  });

  describe('public application with double opt-in (V-31, V-32, V-33)', () => {
    it('shows only the configured fields, models and consents', async () => {
      const form = await api(null, 'join/form');
      expect(form.body).toMatchObject({ clubName: 'Musikverein Talheim', fields: { gender: 'hidden', address: 'required' }, guardianAge: 18 });
      expect(form.body.models.map((m: { key: string }) => m.key)).toEqual(['active', 'youth']);
      expect(form.body.consents.map((c: { name: string }) => c.name)).toEqual(['Zugang zu VM-Web', 'Fotos']);
    });

    it('validates required fields, models, consents and the guardian below 18', async () => {
      const bad = await api(null, 'join/submit', { ...adult(), street: null, modelKey: 'family', consents: [{ consentTypeId: types.list, granted: true }] });
      expect(bad.body.errors.map((e: { path: string }) => e.path).sort()).toEqual(['/body/consents/0/consentTypeId', '/body/modelKey', '/body/street']);
      const child = await api(null, 'join/submit', { ...adult(), firstName: 'Mia', birthDate: addDays(today, -14 * 366), modelKey: 'youth' });
      expect(child.body.errors[0].path).toBe('/body/guardian');
      expect((await api(null, 'join/submit', { ...adult(), statuteAccepted: false })).status).toBe(400);
    });

    it('stores the application as unconfirmed and mails the confirmation link', async () => {
      mails.length = 0;
      expect((await api(null, 'join/submit', adult())).status).toBe(204);
      expect(mails).toHaveLength(1);
      expect(mails[0]).toMatchObject({ to: 'thomas@example.org', from: 'Musikverein <vm@example.org>' });
      expect(mails[0].text).toContain('https://vm.example.org/aufnahme/bestaetigen/');
      const [row] = await testDb.db.select().from(applications).where(eq(applications.email, 'thomas@example.org'));
      expect(row).toMatchObject({ state: 'unconfirmed', firstName: 'Thomas' });
      expect(row.data.gender).toBeNull();
      const inbox = await api('clerk', 'requests/inbox');
      expect(inbox.body.items[0]).toMatchObject({ type: 'application', name: 'Thomas Engel', state: 'unconfirmed', application: { modelName: 'Aktiv', age: 40 } });
    });

    it('drops honeypot submissions silently', async () => {
      mails.length = 0;
      expect((await api(null, 'join/submit', { ...adult(), email: 'bot@example.org', website: 'spam' })).status).toBe(204);
      expect(mails).toHaveLength(0);
      expect(await testDb.db.select().from(applications).where(eq(applications.email, 'bot@example.org'))).toEqual([]);
    });

    it('confirms with the token once', async () => {
      const [row] = await testDb.db.select().from(applications).where(eq(applications.email, 'thomas@example.org'));
      mails.length = 0;
      expect((await api('clerk', `requests/applications/${row.id}/resend-confirmation`, {})).status).toBe(204);
      const token = tokenOf(mails[0]);
      expect((await api(null, 'join/confirm', { token: 'x'.repeat(32) })).status).toBe(404);
      expect((await api(null, 'join/confirm', { token })).body).toEqual({ state: 'confirmed' });
      expect((await api(null, 'join/confirm', { token })).body).toEqual({ state: 'already-confirmed' });
      expect((await api('clerk', `requests/applications/${row.id}/resend-confirmation`, {})).status).toBe(409);
    });
  });

  describe('deciding (V-34, V-57)', () => {
    beforeEach(() => resetLimit());

    it('shows applications only with member.applications', async () => {
      expect((await api('writer', 'requests/inbox')).body.items.every((i: { type: string }) => i.type === 'change')).toBe(true);
      expect((await api('reader', 'requests/inbox')).status).toBe(403);
      const [row] = await testDb.db.select().from(applications).where(eq(applications.email, 'thomas@example.org'));
      expect((await api('writer', `requests/applications/${row.id}`)).status).toBe(403);
      const detail = await api('clerk', `requests/applications/${row.id}`);
      expect(detail.body).toMatchObject({
        state: 'confirmed',
        person: { firstName: 'Thomas', instrument: 'Tuba' },
        model: { key: 'active', name: 'Aktiv' },
        startStatus: { key: 'passive' },
        ensembles: [{ id: ens.youth, name: 'Jugendorchester' }],
        accountPermission: true,
        consents: [
          { name: 'Zugang zu VM-Web', granted: true },
          { name: 'Fotos', granted: false },
        ],
      });
    });

    it('accepts into the own ensembles with the start status and records the consents', async () => {
      const [row] = await testDb.db.select().from(applications).where(eq(applications.email, 'thomas@example.org'));
      expect((await api('clerk', `requests/applications/${row.id}/accept`, { ensembleIds: [ens.orchestra], statusKey: 'passive' })).status).toBe(403);
      const accepted = await api('clerk', `requests/applications/${row.id}/accept`, { ensembleIds: [ens.youth], statusKey: 'passive' });
      expect(accepted.body).toMatchObject({ canCreateAccount: true });
      const [member] = await testDb.db.select().from(members).where(eq(members.id, accepted.body.memberId));
      expect(member).toMatchObject({ firstName: 'Thomas', origin: 'application', email: 'thomas@example.org', entryDate: today });
      const [status] = await testDb.db.select().from(memberStatusHistory).where(eq(memberStatusHistory.memberId, member.id));
      expect(status.statusKey).toBe('passive');
      const consents = await testDb.db.select().from(memberConsents).where(eq(memberConsents.memberId, member.id));
      expect(consents.map((c) => [c.consentTypeId, c.decision, c.form]).sort()).toEqual(
        [
          [types.access, 'granted', 'online'],
          [types.photo, 'revoked', 'online'],
        ].sort(),
      );
      expect((await api('clerk', `requests/applications/${row.id}/accept`, { ensembleIds: [], statusKey: 'passive' })).status).toBe(409);
      expect((await api('clerk', 'requests/inbox?state=done')).body.items[0]).toMatchObject({ state: 'accepted', memberId: member.id });
    });

    it('creates the guardian of a minor and rejects with a mail', async () => {
      mails.length = 0;
      const guardian = { firstName: 'Daniela', lastName: 'Krause', phone: '0172', email: 'daniela@example.org', agrees: true };
      await api(null, 'join/submit', { ...adult(), firstName: 'Mia', lastName: 'Krause', email: 'mia@example.org', birthDate: addDays(today, -14 * 366), modelKey: 'youth', guardian });
      await api(null, 'join/confirm', { token: tokenOf(mails[0]) });
      const [mia] = await testDb.db.select().from(applications).where(eq(applications.email, 'mia@example.org'));
      const accepted = await api('ada', `requests/applications/${mia.id}/accept`, { ensembleIds: [ens.youth], statusKey: 'active' });
      const relations = await testDb.db.select().from(memberRelations).where(eq(memberRelations.memberId, accepted.body.memberId));
      expect(relations).toMatchObject([{ firstName: 'Daniela', lastName: 'Krause' }]);
      const [consent] = await testDb.db.select().from(memberConsents).where(eq(memberConsents.memberId, accepted.body.memberId));
      expect(consent.grantedByName).toBe('Daniela Krause');

      mails.length = 0;
      await api(null, 'join/submit', { ...adult(), firstName: 'Jana', email: 'jana@example.org' });
      const [jana] = await testDb.db.select().from(applications).where(eq(applications.email, 'jana@example.org'));
      expect((await api('clerk', `requests/applications/${jana.id}/accept`, { ensembleIds: [ens.youth], statusKey: 'active' })).status).toBe(409);
      mails.length = 0;
      expect((await api('clerk', `requests/applications/${jana.id}/reject`, { reason: 'unbestätigt' })).status).toBe(204);
      expect(mails).toEqual([]);

      await api(null, 'join/submit', { ...adult(), firstName: 'Jo', email: 'jo@example.org' });
      await api(null, 'join/confirm', { token: tokenOf(mails[0]) });
      const [jo] = await testDb.db.select().from(applications).where(eq(applications.email, 'jo@example.org'));
      mails.length = 0;
      expect((await api('clerk', `requests/applications/${jo.id}/reject`, { reason: 'Bitte melde dich persönlich.' })).status).toBe(204);
      expect(mails[0]).toMatchObject({ to: 'jo@example.org' });
      expect(mails[0].text).toContain('Grund: Bitte melde dich persönlich.');
      expect((await api('clerk', `requests/applications/${jo.id}/reject`, { reason: 'x' })).status).toBe(409);
    });

    it('resumes an acceptance that failed after the member was created', async () => {
      mails.length = 0;
      await api(null, 'join/submit', { ...adult(), firstName: 'Rita', email: 'rita@example.org' });
      await api(null, 'join/confirm', { token: tokenOf(mails[0]) });
      const [rita] = await testDb.db.select().from(applications).where(eq(applications.email, 'rita@example.org'));
      const consents = t.app.get(ConsentRepository);
      const spy = vi.spyOn(consents, 'record').mockRejectedValueOnce(new Error('database gone'));
      expect((await api('clerk', `requests/applications/${rita.id}/accept`, { ensembleIds: [ens.youth], statusKey: 'active' })).status).toBe(500);
      spy.mockRestore();
      const [stuck] = await testDb.db.select().from(applications).where(eq(applications.id, rita.id));
      expect(stuck.state).toBe('accepting');
      expect((await api('clerk', 'requests/inbox')).body.items.some((i: { id: string }) => i.id === rita.id)).toBe(true);
      const resumed = await api('clerk', `requests/applications/${rita.id}/accept`, { ensembleIds: [ens.youth], statusKey: 'active' });
      expect(resumed.body.memberId).toBe(stuck.memberId);
      expect(await testDb.db.select().from(members).where(eq(members.email, 'rita@example.org'))).toHaveLength(1);
      expect(await testDb.db.select().from(memberConsents).where(eq(memberConsents.memberId, resumed.body.memberId))).toHaveLength(2);
    });

    it('resends the confirmation only with member.applications', async () => {
      await api(null, 'join/submit', { ...adult(), firstName: 'Udo', email: 'udo@example.org' });
      const [udo] = await testDb.db.select().from(applications).where(eq(applications.email, 'udo@example.org'));
      expect((await api('writer', `requests/applications/${udo.id}/resend-confirmation`, {})).status).toBe(403);
      expect((await api('clerk', `requests/applications/${udo.id}/resend-confirmation`, {})).status).toBe(204);
    });

    it('deletes unconfirmed applications after the deadline', async () => {
      await api(null, 'join/submit', { ...adult(), firstName: 'Ole', email: 'ole@example.org' });
      expect((await t.app.get(MaintenanceService).run(addDays(today, 3))).results['unconfirmedApplicationsRemoved']).toBe(0);
      expect((await t.app.get(MaintenanceService).run(addDays(today, 9))).results['unconfirmedApplicationsRemoved']).toBe(2);
      expect(await testDb.db.select().from(applications).where(eq(applications.email, 'ole@example.org'))).toEqual([]);
    });
  });

  it('cannot be switched on without mail', async () => {
    const service = t.app.get(JoinSettingsService);
    const mail = t.app.get(MailService);
    const spy = vi.spyOn(mail, 'configured').mockReturnValue(false);
    expect((await api('set', 'member-settings/join-settings/save', { ...(await service.get()), enabled: true })).body.code).toBe('mail-not-configured');
    expect((await api(null, 'join/form')).status).toBe(404);
    spy.mockRestore();
  });

  it('limits submissions per address', async () => {
    await resetLimit();
    let last = 0;
    for (let i = 0; i < 6; i++) last = (await api(null, 'join/submit', { ...adult(), email: `many${i}@example.org` })).status;
    expect(last).toBe(429);
  });
});
