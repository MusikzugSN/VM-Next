import { addDays, addYears, describeAudit, EXITED_STATUS_KEY, type AuditEntry } from '@vm-web/shared';
import { AUDIT_EXPORT_TEXTS } from './audit-export-texts';
import { AuditViewService } from './audit-view.service';
import { eq, inArray } from 'drizzle-orm';
import { AccountRepository } from './account.repository';
import { LOGIN_COOKIE } from '../access/cookies';
import { AuthController } from '../auth/auth.controller';
import { AuthService } from '../auth/auth.service';
import { OIDC_CLIENT } from '../auth/oidc.client';
import { LegalService } from '../legal/legal.service';
import { MemberLinkRepository } from '../auth/member-link.repository';
import { uuidv7 } from '../common/ids/uuid-v7';
import { todayIn } from '../common/time/today';
import { accountingClaimItems, accountingClaims, auditEntries, changeRequests, clubSettings, memberEnsembles, members, memberStatusHistory, users } from '../db/schema';
import { MemberSettingsController } from '../member-settings/member-settings.controller';
import { LibraryBuilder } from '../testing/library-builder';
import { FakeOidcClient, privacyTestProviders, registerMemberResolver } from '../testing/member-providers';
import { DocumentService } from '../members-core/documents/document.service';
import { createTestApp, type TestApp } from '../testing/test-app';
import { createTestDatabase, TEST_DATABASE_URL, type TestDatabase } from '../testing/test-database';
import { AuditController } from './audit.controller';
import { MaintenanceService } from '../maintenance/maintenance.service';
import { MePrivacyController } from './me-privacy.controller';
import { MemberArchiveController } from './member-archive.controller';
import { MemberPrivacyController } from './member-privacy.controller';
import { RequestsController } from './requests.controller';
import { ApplicationsController } from '../join/applications.controller';

const TIMEZONE = 'Europe/Berlin';
const ISSUER = 'https://idp.test/realms/verein';
type Who = 'oskar' | 'yuna' | 'dora' | 'ada' | 'set' | 'anna' | 'stranger' | 'newbie';

describe.skipIf(!TEST_DATABASE_URL)('Datenschutz und Zugang (TEST_DATABASE_URL)', () => {
  let testDb: TestDatabase;
  let t: TestApp;
  const today = todayIn(TIMEZONE);
  const year = Number(today.slice(0, 4));
  const ens = {} as Record<'root' | 'orchestra' | 'youth', string>;
  const ids = {} as Record<Who, string>;
  const m = {} as Record<'anna' | 'kid' | 'bert' | 'exited' | 'ancient' | 'soon', string>;
  const idpCalls: Array<{ url: string; method: string; body: unknown }> = [];
  let photoTypeId = '';

  const fakeFetch = async (url: string, init?: RequestInit) => {
    idpCalls.push({ url, method: init?.method ?? 'GET', body: init?.body ? JSON.parse(String(init.body)) : null });
    if (url.endsWith('/users') && init?.method === 'POST') {
      const username = (JSON.parse(String(init.body)) as { username: string }).username;
      if (username === 'taken') return new Response(JSON.stringify({ errorMessage: 'User exists' }), { status: 409 });
      return new Response(null, { status: 201, headers: { location: `${ISSUER.replace('/realms/', '/admin/realms/')}/users/sub-${username}` } });
    }
    return new Response(null, { status: 204 });
  };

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
    const buffer = await res.arrayBuffer();
    return { status: res.status, body: buffer.byteLength, type };
  };

  const insertMember = async (name: string, ensembleId: string | null, extra: Partial<typeof members.$inferInsert> = {}) => {
    const id = uuidv7();
    await testDb.db.insert(members).values({ id, memberNumber: `P-${name}`, firstName: name, lastName: 'Daten', birthDate: '1980-03-03', email: `${name.toLowerCase()}@example.org`, city: 'Altstadt', ...extra });
    if (ensembleId) await testDb.db.insert(memberEnsembles).values({ id: uuidv7(), memberId: id, ensembleId, validFrom: '2000-01-01' });
    await testDb.db.insert(memberStatusHistory).values({ id: uuidv7(), memberId: id, statusKey: 'active', validFrom: '2000-01-01' });
    return id;
  };

  const exit = async (memberId: string, validFrom: string) => {
    await testDb.db.insert(memberStatusHistory).values({ id: uuidv7(), memberId, statusKey: EXITED_STATUS_KEY, validFrom });
  };

  beforeAll(async () => {
    testDb = await createTestDatabase('privacy');
    const b = new LibraryBuilder(testDb.db);
    ens.root = await b.ensemble('Verein', null);
    ens.orchestra = await b.ensemble('Hauptorchester', ens.root);
    ens.youth = await b.ensemble('Jugendorchester', ens.root);
    await testDb.db.insert(clubSettings).values({ clubName: 'Verein' });
    const reader = await b.role('Lesen', ['member.read']);
    const writer = await b.role('Schreiben', ['member.write']);
    const deleter = await b.role('Löschen', ['member.delete']);
    const settings = await b.role('Einstellungen', ['member.settings']);
    const nothing = await b.role('Nichts', []);
    ids.oskar = await b.user('Oskar');
    ids.yuna = await b.user('Yuna');
    ids.dora = await b.user('Dora');
    ids.set = await b.user('Setzer');
    ids.anna = await b.user('Anna');
    ids.stranger = await b.user('Fremd');
    ids.newbie = await b.user('Neu');
    ids.ada = await b.user('Ada', { isAdmin: true });
    await b.member(ids.oskar, ens.orchestra, writer);
    await b.member(ids.yuna, ens.orchestra, reader);
    await b.member(ids.dora, ens.orchestra, deleter);
    await b.member(ids.set, ens.youth, settings);
    await b.member(ids.anna, ens.orchestra, nothing);
    await b.member(ids.stranger, ens.youth, nothing);

    m.anna = await insertMember('Anna', ens.orchestra, { accountUserId: ids.anna });
    m.kid = await insertMember('Kim', ens.orchestra, { birthDate: addDays(today, -10 * 366) });
    m.bert = await insertMember('Bert', ens.orchestra);
    m.exited = await insertMember('Ex', null);
    await exit(m.exited, `${year - 3}-07-01`);
    m.ancient = await insertMember('Uralt', null);
    await exit(m.ancient, `${year - 20}-01-01`);
    m.soon = await insertMember('Bald', null);
    const soonDue = addDays(today, 15);
    await exit(m.soon, addYears(soonDue, -10));

    t = await createTestApp(
      {
        controllers: [MemberSettingsController, MemberPrivacyController, MePrivacyController, RequestsController, ApplicationsController, MemberArchiveController, AuditController, AuthController],
        providers: [...privacyTestProviders(fakeFetch), AuthService, { provide: LegalService, useValue: {} }],
      },
      { database: testDb.db, config: { APP_TIMEZONE: TIMEZONE, IDP_KIND: 'keycloak', OIDC_ISSUER_URL: ISSUER } },
    );
    registerMemberResolver(t);
  });

  afterAll(async () => {
    await t?.close();
    await testDb?.close();
  });

  describe('consent types and consents (V-21, V-22)', () => {
    it('manages types with member.settings only', async () => {
      expect((await api('oskar', 'member-settings/consent-types')).status).toBe(403);
      const saved = await api('set', 'member-settings/consent-types/save', { id: null, name: 'Fotos', effects: ['photo-list'], text: 'Fotos dürfen gezeigt werden.' });
      expect(saved.status).toBe(200);
      const type = saved.body.items.find((i: { name: string }) => i.name === 'Fotos');
      photoTypeId = type.id;
      expect(type.current.text).toBe('Fotos dürfen gezeigt werden.');
      const early = await api('set', `member-settings/consent-types/${photoTypeId}/new-text-version`, { validFrom: addDays(today, -1), text: 'Neu' });
      expect(early.status).toBe(400);
      const sameDay = await api('set', `member-settings/consent-types/${photoTypeId}/new-text-version`, { validFrom: today, text: 'Neu' });
      expect(sameDay.body.code).toBe('version-date-taken');
      const planned = await api('set', `member-settings/consent-types/${photoTypeId}/new-text-version`, { validFrom: addDays(today, 30), text: 'Fotos, neu gefasst.' });
      expect(planned.body.items.find((i: { id: string }) => i.id === photoTypeId).planned.text).toBe('Fotos, neu gefasst.');
    });

    it('records consents with member.write and asks for a guardian below 16', async () => {
      const body = { consentTypeId: photoTypeId, decision: 'granted', form: 'paper', decidedOn: today, grantedBy: null };
      expect((await api('yuna', `members/${m.anna}/record-consent`, body)).status).toBe(403);
      expect((await api('stranger', `members/${m.anna}/record-consent`, body)).status).toBe(404);
      const adult = await api('oskar', `members/${m.anna}/record-consent`, body);
      expect(adult.status).toBe(200);
      expect(adult.body.items.find((i: { type: { id: string } }) => i.type.id === photoTypeId)).toMatchObject({ state: 'granted', form: 'paper', recordedBy: 'Oskar' });

      const child = await api('oskar', `members/${m.kid}/record-consent`, body);
      expect(child.status).toBe(400);
      expect(child.body.errors[0].path).toBe('/body/grantedBy');
      const withGuardian = await api('oskar', `members/${m.kid}/record-consent`, { ...body, grantedBy: 'Mutter Daten' });
      expect(withGuardian.body.needsGuardian).toBe(true);
      expect(withGuardian.body.items.find((i: { type: { id: string } }) => i.type.id === photoTypeId).grantedBy).toBe('Mutter Daten');

      expect((await api('yuna', `members/${m.kid}/consents`)).status).toBe(200);
      const audit = await testDb.db.select().from(auditEntries).where(eq(auditEntries.memberId, m.kid));
      expect(audit.some((a) => a.field === 'consent.Fotos' && a.newValue === 'granted')).toBe(true);
    });
  });

  describe('account (V-27, V-28)', () => {
    it('needs the account permission before creating an identity server account', async () => {
      const view = await api('yuna', `members/${m.bert}/account`);
      expect(view.body).toMatchObject({ state: 'none', permission: { granted: false }, canWrite: false, idp: { kind: 'keycloak', managed: true, invites: ['email'], host: 'idp.test' } });
      expect(view.body.proposal.username).toBe('bert.daten');
      const missing = await api('oskar', `members/${m.bert}/start-idp-account`, { username: 'bert.daten', invite: 'email' });
      expect(missing.body.code).toBe('account-permission-missing');
      const confirmed = await api('oskar', `members/${m.bert}/confirm-account-permission`, { form: 'paper', decidedOn: today });
      expect(confirmed.body.permission).toMatchObject({ granted: true, form: 'paper' });
    });

    describe('created at the identity server', () => {
      const start = async (who: Who, username = 'bert.daten', invite = 'email') => {
        const headers = await t.loginAs({ userId: ids[who] });
        const res = await fetch(`${t.baseUrl}/members/${m.bert}/start-idp-account`, { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify({ username, invite }) });
        const body = (await res.json()) as { redirect?: string; code?: string };
        const state = body.redirect ? (new URL(body.redirect).searchParams.get('state') ?? '') : '';
        return { status: res.status, code: body.code, state, session: headers['cookie'] };
      };
      const back = async (state: string, session: string, query = 'code=abc') => {
        const res = await fetch(`${t.baseUrl}/auth/callback?${query}&state=${state}`, { headers: { cookie: `${LOGIN_COOKIE}=${state}; ${session}` }, redirect: 'manual' });
        const target = new URL(res.headers.get('location') ?? '');
        return { result: target.searchParams.get('account'), path: target.pathname, cookies: res.headers.getSetCookie().join() };
      };
      const signedInAs = (sub: string, accessToken = 'fresh-token') => {
        t.app.get<FakeOidcClient>(OIDC_CLIENT).claims = { sub, name: null, email: null, picture: null, idToken: null, accessToken };
      };
      const subjectOf = async (who: Who) => (await testDb.db.select({ sub: users.oidcSub }).from(users).where(eq(users.id, ids[who])))[0].sub;
      const stateOfBert = async () => (await api('oskar', `members/${m.bert}/account`)).body.state;

      beforeEach(async () => {
        idpCalls.length = 0;
        signedInAs(await subjectOf('oskar'));
      });

      it('needs the right and a supported invitation', async () => {
        expect((await start('yuna')).status).toBe(403);
        expect((await start('oskar', 'bert.daten', 'link')).status).toBe(400);
        expect((await api('oskar', `members/${m.bert}/create-idp-account`, { username: 'bert.daten', invite: 'email' })).status).toBe(409);
      });

      it('creates nothing when it is cancelled or the identity server fails', async () => {
        const cancelled = await start('oskar');
        expect((await back(cancelled.state, cancelled.session, 'error=access_denied')).result).toBe('cancelled');
        const failed = await start('oskar');
        t.app.get<FakeOidcClient>(OIDC_CLIENT).claims = null;
        expect((await back(failed.state, failed.session)).result).toBe('unavailable');
        expect(idpCalls).toEqual([]);
      });

      it('returns to the member when the account cannot be saved', async () => {
        const { state, session } = await start('oskar');
        const save = vi.spyOn(t.app.get(AccountRepository), 'markPending').mockRejectedValueOnce(new Error('database gone'));
        expect(await back(state, session)).toMatchObject({ result: 'not-saved', path: `/members/${m.bert}` });
        save.mockRestore();
        expect(await stateOfBert()).toBe('none');
      });

      it('creates nothing for another session or another person at the identity server', async () => {
        const first = await start('oskar');
        const other = await t.loginAs({ userId: ids.oskar });
        expect((await back(first.state, other['cookie'])).result).toBe('expired');
        const second = await start('oskar');
        signedInAs('someone-else');
        expect((await back(second.state, second.session)).result).toBe('other-person');
        expect(idpCalls).toEqual([]);
      });

      it('checks the right again when the person comes back', async () => {
        const { state, session } = await start('oskar');
        const ensembles = await testDb.db.select().from(memberEnsembles).where(eq(memberEnsembles.memberId, m.bert));
        await testDb.db.update(memberEnsembles).set({ ensembleId: ens.youth }).where(eq(memberEnsembles.memberId, m.bert));
        expect((await back(state, session)).result).toBe('not-possible');
        await testDb.db.update(memberEnsembles).set({ ensembleId: ensembles[0].ensembleId }).where(eq(memberEnsembles.memberId, m.bert));
        expect(idpCalls).toEqual([]);
      });

      it('reports a rejected account', async () => {
        const { state, session } = await start('oskar', 'taken');
        expect((await back(state, session)).result).toBe('rejected');
        expect(await stateOfBert()).toBe('none');
      });

      it('creates the user with the fresh token, once, and keeps the session', async () => {
        const { state, session } = await start('oskar');
        const done = await back(state, session);
        expect(done).toMatchObject({ result: 'created', path: `/members/${m.bert}` });
        expect(done.cookies).not.toContain('vmweb_session');
        expect(await stateOfBert()).toBe('pending');
        expect(idpCalls.map((c) => `${c.method} ${c.url.replace(/\?.*/, '')}`)).toEqual([
          'POST https://idp.test/admin/realms/verein/users',
          'PUT https://idp.test/admin/realms/verein/users/sub-bert.daten/execute-actions-email',
        ]);
        expect(idpCalls[0].body).toMatchObject({ username: 'bert.daten', email: 'bert@example.org', firstName: 'Bert' });
        const [entry] = await testDb.db.select().from(auditEntries).where(eq(auditEntries.field, 'account.pending'));
        expect(entry).toMatchObject({ memberId: m.bert, userId: ids.oskar, newValue: 'bert.daten' });
        expect((await back(state, session)).path).toBe('/login');
        expect((await api('oskar', `members/${m.bert}/take-idp-invite`, {})).body).toEqual({ inviteLink: null });
      });
    });

    it('links the member on the first login by subject', async () => {
      const links = t.app.get(MemberLinkRepository);
      expect(await links.linkOnLogin(ids.newbie, { sub: 'other', email: null, emailVerified: false })).toBeNull();
      expect(await links.linkOnLogin(ids.newbie, { sub: 'sub-bert.daten', email: null, emailVerified: false })).toBe(m.bert);
      const view = await api('oskar', `members/${m.bert}/account`);
      expect(view.body).toMatchObject({ state: 'active', account: { userId: ids.newbie, name: 'Neu' } });
      expect((await api('ada', `members/${m.kid}/link-account`, { userId: ids.newbie })).body.code).toBe('account-permission-missing');
      expect((await api('oskar', `members/${m.kid}/confirm-account-permission`, { form: 'paper', decidedOn: today })).body).toMatchObject({ errors: [{ path: '/body/grantedBy' }] });
      expect((await api('oskar', `members/${m.kid}/confirm-account-permission`, { form: 'paper', decidedOn: today, grantedBy: 'Petra Daten' })).status).toBe(200);
      expect((await api('ada', `members/${m.kid}/link-account`, { userId: ids.newbie })).body.code).toBe('already-linked');
    });

    it('blocks the account when the permission is revoked and links manually', async () => {
      const types = await api('oskar', `members/${m.bert}/consents`);
      const access = types.body.items.find((i: { type: { effects: string[] } }) => i.type.effects.includes('account-access'));
      await api('oskar', `members/${m.bert}/record-consent`, { consentTypeId: access.type.id, decision: 'revoked', form: 'paper', decidedOn: today, grantedBy: null });
      expect((await api('oskar', `members/${m.bert}/account`)).body.state).toBe('blocked');
      const [newbie] = await testDb.db.select({ status: users.status }).from(users).where(eq(users.id, ids.newbie));
      expect(newbie.status).toBe('blocked');

      expect((await api('oskar', `members/${m.bert}/unlink-account`, {})).body.state).toBe('none');
      expect((await api('yuna', `members/${m.bert}/linkable-accounts`)).status).toBe(403);
      const linkable = await api('oskar', `members/${m.bert}/linkable-accounts`);
      const linkableIds = linkable.body.items.map((u: { id: string }) => u.id);
      expect(linkableIds).toContain(ids.dora);
      expect(linkableIds).not.toContain(ids.anna);
      expect(linkableIds).not.toContain(ids.stranger);
      expect((await api('oskar', `members/${m.bert}/link-account`, { userId: ids.dora })).body.code).toBe('account-permission-missing');
      expect((await api('ada', `members/${m.bert}/linkable-accounts`)).body.items.map((u: { id: string }) => u.id)).toContain(ids.stranger);
    });
  });

  it('withdraws a pending invitation when the permission is revoked (V-22, V-27)', async () => {
    const eva = await insertMember('Eva', ens.orchestra);
    const confirmed = await api('oskar', `members/${eva}/confirm-account-permission`, { form: 'paper', decidedOn: today });
    expect(confirmed.status).toBe(200);
    await t.app.get(AccountRepository).markPending(eva, { subject: 'sub-eva', username: 'eva.daten' });
    const typeId = (await api('oskar', `members/${eva}/consents`)).body.items.find((i: { type: { effects: string[] } }) => i.type.effects.includes('account-access')).type.id;
    await api('oskar', `members/${eva}/record-consent`, { consentTypeId: typeId, decision: 'revoked', form: 'paper', decidedOn: today, grantedBy: null });
    expect((await api('oskar', `members/${eva}/account`)).body).toMatchObject({ state: 'none', pending: null });
    expect(await t.app.get(MemberLinkRepository).linkOnLogin(ids.stranger, { sub: 'sub-eva', email: null, emailVerified: false })).toBeNull();
  });

  it('links on login by verified e-mail only when exactly one invited member matches, subject first (V-28)', async () => {
    const links = t.app.get(MemberLinkRepository);
    const accounts = t.app.get(AccountRepository);
    const one = await insertMember('Lena', ens.orchestra, { email: 'lena@example.org' });
    await accounts.markPending(one, { subject: null, username: 'lena' });
    const userA = uuidv7();
    const userB = uuidv7();
    await testDb.db.insert(users).values([
      { id: userA, oidcSub: 'sub-a', name: 'A', email: 'lena@example.org' },
      { id: userB, oidcSub: 'sub-b', name: 'B', email: 'twin@example.org' },
    ]);
    expect(await links.linkOnLogin(userA, { sub: 'sub-a', email: 'lena@example.org', emailVerified: false })).toBeNull();
    expect(await links.linkOnLogin(userA, { sub: 'sub-a', email: 'LENA@example.org', emailVerified: true })).toBe(one);
    const twin1 = await insertMember('Zwilling1', ens.orchestra, { email: 'twin@example.org' });
    const twin2 = await insertMember('Zwilling2', ens.orchestra, { email: 'twin@example.org' });
    await accounts.markPending(twin1, { subject: null, username: 'z1' });
    await accounts.markPending(twin2, { subject: 'sub-b', username: 'z2' });
    expect(await links.linkOnLogin(userB, { sub: 'sub-b', email: 'twin@example.org', emailVerified: true })).toBe(twin2);
  });

  describe('my member data and change requests (V-29, V-30)', () => {
    it('shows the own data and needs a linked member', async () => {
      expect((await api('stranger', 'me/member-data')).body.code).toBe('no-member-linked');
      const data = await api('anna', 'me/member-data');
      expect(data.status).toBe(200);
      expect(data.body.member).toMatchObject({ firstName: 'Anna', city: 'Altstadt' });
      expect(data.body.memberYears).toBeGreaterThan(20);
    });

    it('lets the member decide own consents but not the account permission', async () => {
      const mine = await api('anna', 'me/member-consents');
      expect(mine.body.canDecide).toBe(true);
      const photo = mine.body.items.find((i: { type: { id: string } }) => i.type.id === photoTypeId);
      expect(photo).toMatchObject({ state: 'granted', selfDecidable: true, text: 'Fotos dürfen gezeigt werden.' });
      const revoked = await api('anna', 'me/member-consents/decide', { consentTypeId: photoTypeId, decision: 'revoked' });
      expect(revoked.body.items.find((i: { type: { id: string } }) => i.type.id === photoTypeId)).toMatchObject({ state: 'revoked', form: 'online' });
      const access = mine.body.items.find((i: { type: { effects: string[] } }) => i.type.effects.includes('account-access'));
      expect((await api('anna', 'me/member-consents/decide', { consentTypeId: access.type.id, decision: 'revoked' })).status).toBe(403);
    });

    it('applies change requests now or on their date and lets the member withdraw', async () => {
      const created = await api('anna', 'me/change-requests/create', { changes: { city: 'Neustadt', phone: '0123' }, validFrom: today, message: 'Umgezogen' });
      expect(created.status).toBe(200);
      const request = created.body.items[0];
      expect(request.changes).toEqual([
        { field: 'phone', before: null, after: '0123' },
        { field: 'city', before: 'Altstadt', after: 'Neustadt' },
      ]);
      const inbox = await api('oskar', 'requests/inbox');
      expect(inbox.body.counts.open).toBe(1);
      expect(inbox.body.items[0]).toMatchObject({ type: 'change', name: 'Anna Daten', fields: ['phone', 'city'] });
      expect((await api('stranger', 'requests/inbox')).status).toBe(403);
      expect((await api('yuna', `requests/changes/${request.id}/apply`, {})).status).toBe(403);
      expect((await api('stranger', `requests/changes/${request.id}`)).status).toBe(404);
      const applied = await api('oskar', `requests/changes/${request.id}/apply`, {});
      expect(applied.body).toMatchObject({ state: 'applied', decidedBy: 'Oskar' });
      expect((await api('oskar', `requests/changes/${request.id}/apply`, {})).status).toBe(409);
      const [anna] = await testDb.db.select({ city: members.city, phone: members.phone }).from(members).where(eq(members.id, m.anna));
      expect(anna).toEqual({ city: 'Neustadt', phone: '0123' });

      const later = (await api('anna', 'me/change-requests/create', { changes: { lastName: 'Später' }, validFrom: addDays(today, 10), message: null })).body.items[0];
      expect((await api('oskar', `requests/changes/${later.id}/apply`, {})).body.state).toBe('scheduled');
      expect((await api('anna', 'me/member-data')).body.member.lastName).toBe('Daten');
      const result = await t.app.get(MaintenanceService).run(addDays(today, 10));
      expect(result).toMatchObject({ results: { changeRequestsApplied: 1, membersReduced: 1 }, failed: [] });
      const [renamed] = await testDb.db.select({ lastName: members.lastName }).from(members).where(eq(members.id, m.anna));
      expect(renamed.lastName).toBe('Später');
      const [jobEntry] = await testDb.db.select().from(auditEntries).where(eq(auditEntries.newValue, 'Später'));
      expect(jobEntry).toMatchObject({ userId: null, userName: 'VM-Web', memberId: m.anna });

      const withdrawn = await api('anna', 'me/change-requests/create', { changes: { email: null }, validFrom: today, message: null });
      const third = withdrawn.body.items[0];
      expect((await api('anna', `me/change-requests/${third.id}/withdraw`, {})).body.items[0].state).toBe('withdrawn');
      expect((await api('anna', `me/change-requests/${third.id}/withdraw`, {})).status).toBe(404);

      const rejectMe = (await api('anna', 'me/change-requests/create', { changes: { city: 'Nirgendwo' }, validFrom: today, message: null })).body.items[0];
      const rejected = await api('oskar', `requests/changes/${rejectMe.id}/reject`, { reason: 'Adresse unklar' });
      expect(rejected.body).toMatchObject({ state: 'rejected', reason: 'Adresse unklar' });
      expect((await api('oskar', 'requests/inbox?state=done')).body.items).toHaveLength(4);
      expect((await api('oskar', `members/${m.anna}/change-requests`)).body.items[0].canWrite).toBe(true);
      expect((await api('yuna', `members/${m.anna}/change-requests`)).body.items[0].canWrite).toBe(false);
    });
  });

  describe('own IBAN (BU-20)', () => {
    const IBAN = 'DE89370400440532013000';
    const ibanOf = async (id: string) => (await testDb.db.select({ iban: members.iban }).from(members).where(eq(members.id, id)))[0].iban;

    it('is set and deleted only by the person and only when valid', async () => {
      expect((await api(null, 'me/member-data/set-iban', { iban: IBAN })).status).toBe(401);
      expect((await api('stranger', 'me/member-data/set-iban', { iban: IBAN })).body.code).toBe('no-member-linked');
      for (const iban of ['DE89370400440532013001', 'Sparkasse', 'DE89']) {
        const wrong = await api('anna', 'me/member-data/set-iban', { iban });
        expect(wrong.body.errors).toEqual([{ path: '/body/iban', code: 'invalid_format' }]);
        expect(JSON.stringify(wrong.body)).not.toContain(iban);
      }
      expect((await api('anna', 'me/member-data/set-iban', { iban: 'de89 3704 0044 0532 0130 00' })).status).toBe(204);
      expect((await api('anna', 'me/member-data')).body.iban).toBe(IBAN);
      expect((await api('anna', 'me/member-data/set-iban', { iban: null })).status).toBe(204);
      expect(await ibanOf(m.anna)).toBeNull();
      expect((await api('anna', 'me/member-data/set-iban', { iban: IBAN })).status).toBe(204);
    });

    it('stays out of the audit log and every answer to other people', async () => {
      const entries = (await testDb.db.select().from(auditEntries).where(eq(auditEntries.memberId, m.anna))).filter((entry) => entry.field === 'iban');
      expect(entries).toHaveLength(3);
      for (const entry of entries) expect(entry).toMatchObject({ block: 'master-data', userName: 'Anna', oldValue: null, newValue: null });
      expect(JSON.stringify(await testDb.db.select().from(auditEntries))).not.toContain('370400440532');

      for (const who of ['oskar', 'yuna', 'dora', 'ada'] as const) {
        const answers = await Promise.all(['data-export?format=json', 'change-requests', 'account', 'consents'].map((path) => api(who, `members/${m.anna}/${path}`)));
        expect(answers.map((answer) => answer.status), who).toEqual([200, 200, 200, 200]);
        expect(JSON.stringify(answers), who).not.toContain('370400440532');
        expect(answers[0].body.member.iban, who).toBe('Gespeichert, steht nur in der eigenen Auskunft');
      }
      expect((await api('anna', 'me/data-export?format=json')).body.member.iban).toBe(IBAN);
      expect((await api('yuna', `members/${m.bert}/data-export?format=json`)).body.member.iban).toBeNull();
    });

    it('goes when the account is unlinked, so the next account never sees it', async () => {
      const user = uuidv7();
      await testDb.db.insert(users).values({ id: user, oidcSub: 'sub-iban', name: 'Ina' });
      const ina = await insertMember('Ina', ens.orchestra, { accountUserId: user, iban: IBAN });
      expect((await api('oskar', `members/${ina}/unlink-account`, {})).status).toBe(200);
      expect(await ibanOf(ina)).toBeNull();
      const fields = (await testDb.db.select().from(auditEntries).where(eq(auditEntries.memberId, ina))).filter((entry) => entry.kind === 'change').map((entry) => entry.field);
      expect(fields.sort()).toEqual(['account.user', 'iban']);
    });
  });

  describe('data export (V-24)', () => {
    it('contains the own claims and shows their IBAN only to the person (V-24, BU-17, BU-20)', async () => {
      const claim = { ensembleId: ens.root, amountCents: 1260, iban: 'DE89370400440532013000', waived: false, submittedByName: 'Name' };
      const own = uuidv7();
      await testDb.db.insert(accountingClaims).values([
        { ...claim, id: own, title: 'Fahrt zur Probe', submittedBy: ids.anna },
        { ...claim, id: uuidv7(), title: 'Fremde Auslage', submittedBy: ids.stranger },
      ]);
      await testDb.db.insert(accountingClaimItems).values({ id: uuidv7(), claimId: own, position: 0, text: 'Talheim und zurück', spentOn: '2026-12-01', amountCents: 1260, km: 42, rateCents: 30 });
      const { claims } = (await api('anna', 'me/data-export?format=json')).body;
      expect(claims).toEqual([
        expect.objectContaining({ title: 'Fahrt zur Probe', ensemble: 'Verein', status: 'submitted', iban: claim.iban, certificates: [], items: [{ text: 'Talheim und zurück', spentOn: '2026-12-01', amountCents: 1260, km: 42, missingReason: null }] }),
      ]);
      const forOthers = (await api('yuna', `members/${m.anna}/data-export?format=json`)).body;
      expect(forOthers.claims[0]).toMatchObject({ title: 'Fahrt zur Probe', iban: 'Gespeichert, steht nur in der eigenen Auskunft' });
      expect(JSON.stringify(forOthers)).not.toContain('370400440532');
      expect((await api('yuna', `members/${m.anna}/data-export`)).type).toContain('application/pdf');
    });

    it('exports as JSON and PDF with member.read', async () => {
      expect((await api('stranger', `members/${m.anna}/data-export`)).status).toBe(404);
      const json = await api('yuna', `members/${m.anna}/data-export?format=json`);
      expect(json.status).toBe(200);
      expect(json.type).toContain('application/json');
      expect(json.body.member.firstName).toBe('Anna');
      expect(json.body.criminalRecord).toBeUndefined();
      const pdf = await api('yuna', `members/${m.anna}/data-export`);
      expect(pdf.type).toContain('application/pdf');
      expect(pdf.body).toBeGreaterThan(500);
      expect((await api('anna', 'me/data-export?format=json')).body.member.lastName).toBe('Später');
      expect((await api('stranger', 'me/data-export')).status).toBe(404);
      const exported = await testDb.db.select().from(auditEntries).where(eq(auditEntries.block, 'data-export'));
      expect(exported.filter((e) => e.memberId === m.anna).length).toBeGreaterThanOrEqual(3);
    });
  });

  describe('audit log (V-25)', () => {
    it('is admin only', async () => {
      expect((await api('oskar', `members/${m.anna}/audit`)).status).toBe(403);
      expect((await api('oskar', 'audit/entries')).status).toBe(403);
      const forMember = await api('ada', `members/${m.anna}/audit`);
      expect(forMember.body.items.length).toBeGreaterThan(3);
      expect(forMember.body.items.every((e: { member: { id: string } | null }) => e.member?.id === m.anna)).toBe(true);
      const page = await api('ada', 'audit/entries?limit=2');
      expect(page.body.items).toHaveLength(2);
      const next = await api('ada', `audit/entries?limit=2&cursor=${encodeURIComponent(page.body.nextCursor)}`);
      expect(next.body.items[0].id).not.toBe(page.body.items[0].id);
      const options = await api('ada', 'audit/filter-options');
      expect(options.body.users.map((u: { name: string }) => u.name)).toContain('Oskar');
      expect(options.body.retentionMonths).toBe(24);
      const file = await api('ada', 'audit/export');
      expect(file.type).toContain('spreadsheetml');
    });

    it('describes every entry these tests wrote', async () => {
      const page = await api('ada', 'audit/entries?reads=include&limit=100');
      const unknown = page.body.items.filter((e: AuditEntry) => !describeAudit(e, page.body.labels, AUDIT_EXPORT_TEXTS).known);
      expect(unknown).toEqual([]);
    });

    describe('reads', () => {
      const at = (minute: number, second = 0) => new Date(Date.UTC(2020, 0, 1, 10, minute, second));
      const read = (when: Date, block: string, who: Who = 'oskar', memberId: string | null = m.bert) => ({ id: uuidv7(), at: when, kind: 'read', userId: ids[who], userName: who, memberId, block, field: null, oldValue: null, newValue: null });
      const list = async (query: string) => (await api('ada', `audit/entries?from=2020-01-01&to=2020-01-01&${query}`)).body;

      beforeAll(async () => {
        const visit = ['header', 'master-data', 'ensembles', 'status', 'membership', 'honors', 'offices', 'header'];
        await testDb.db.insert(auditEntries).values([
          ...visit.map((block, i) => read(at(0, i * 5), block)),
          read(at(4), 'exit'),
          read(at(10), 'header'),
          read(at(0, 30), 'header', 'yuna'),
          read(at(0, 31), 'header', 'oskar', m.anna),
          read(at(0, 32), 'applications', 'oskar', null),
          { ...read(at(2), 'status'), kind: 'change', field: 'status.status', oldValue: 'active', newValue: EXITED_STATUS_KEY },
          { ...read(at(2), 'status'), kind: 'change', field: 'status.validFrom', oldValue: '2000-01-01', newValue: '2020-04-01' },
          { ...read(at(3), 'exit'), kind: 'change', field: 'exit.status', oldValue: 'active', newValue: EXITED_STATUS_KEY },
          { ...read(at(3), 'exit'), kind: 'change', field: 'exit.exitDate', newValue: '2020-12-31' },
        ]);
      });

      it('are left out unless asked for', async () => {
        const page = await list('limit=50');
        expect(page.items.map((e: AuditEntry) => [e.kind, e.field, e.validFrom])).toEqual(
          expect.arrayContaining([
            ['change', 'status.status', '2020-04-01'],
            ['change', 'status.validFrom', null],
            ['change', 'exit.status', '2021-01-01'],
          ]),
        );
        expect(page.items).toHaveLength(4);
        expect(page.labels.statuses[EXITED_STATUS_KEY]).toBe('Ausgetreten');
      });

      it('are grouped per person and member until a break of more than five minutes', async () => {
        const groups = (await list('kind=read&limit=50')).items;
        expect(groups.map((e: AuditEntry) => [e.user.name, e.member?.id ?? null, e.reads?.count])).toEqual([
          ['oskar', m.bert, 1],
          ['oskar', m.bert, 9],
          ['oskar', null, 1],
          ['oskar', m.anna, 1],
          ['yuna', m.bert, 1],
        ]);
        expect(groups[1].reads).toEqual({
          count: 9,
          blocks: ['header', 'master-data', 'ensembles', 'status', 'membership', 'honors', 'offices', 'exit'],
          from: at(0).toISOString(),
          to: at(4).toISOString(),
        });
      });

      it('keep every group exactly once across pages', async () => {
        const seen: string[] = [];
        let cursor = '';
        do {
          const page = await list(`reads=include&limit=2${cursor && `&cursor=${encodeURIComponent(cursor)}`}`);
          seen.push(...page.items.map((e: AuditEntry) => e.id));
          cursor = page.nextCursor ?? '';
        } while (cursor);
        expect(seen).toHaveLength(9);
        expect(new Set(seen).size).toBe(9);
      });

      it('stay ungrouped in the export', async () => {
        const xlsx = vi.spyOn(t.app.get(DocumentService), 'xlsx');
        await t.app.get(AuditViewService).export({ from: '2020-01-01', to: '2020-01-01', reads: 'include', limit: 50 });
        const [[sheet]] = xlsx.mock.calls[0];
        expect(sheet.rows).toHaveLength(17);
        expect(sheet.rows).toContainEqual(['01.01.2020, 11:02:00', 'oskar', 'Geändert', 'Bert Daten', 'Status', 'Neuer Status', 'Aktiv', 'Ausgetreten']);
      });
    });
  });

  describe('archive (V-23)', () => {
    it('lists exited members with their reduction date', async () => {
      const list = await api('yuna', 'member-archive/list');
      const ex = list.body.items.find((i: { id: string }) => i.id === m.exited);
      expect(list.body.items.find((i: { id: string }) => i.id === m.ancient).reducedOn).not.toBeNull();
      expect(ex).toMatchObject({ exitDate: `${year - 3}-06-30`, reducesOn: `${year + 7}-06-30`, reducedOn: null, canDelete: false });
      expect(list.body.items.map((i: { id: string }) => i.id)).not.toContain(m.anna);
      expect((await api('stranger', 'member-archive/list')).status).toBe(403);
      const soon = await api('yuna', 'member-archive/list?reducesWithinDays=30');
      expect(soon.body.items.map((i: { id: string }) => i.id)).toEqual([m.soon]);
    });

    it('reduces on demand with member.delete and by the daily job', async () => {
      expect((await api('oskar', `member-archive/${m.exited}/reduce-now`, {})).status).toBe(403);
      expect((await api('dora', `member-archive/${m.anna}/reduce-now`, {})).status).toBe(409);
      await testDb.db.update(members).set({ iban: 'DE89370400440532013000' }).where(inArray(members.id, [m.exited, m.soon]));
      expect((await api('dora', `member-archive/${m.exited}/reduce-now`, {})).status).toBe(204);
      const [ex] = await testDb.db.select({ iban: members.iban, email: members.email, city: members.city, reducedAt: members.reducedAt }).from(members).where(eq(members.id, m.exited));
      expect(ex.iban).toBeNull();
      expect(ex.email).toBeNull();
      expect(ex.city).toBeNull();
      expect(ex.reducedAt).not.toBeNull();
      expect((await api('dora', `member-archive/${m.exited}/reduce-now`, {})).status).toBe(409);

      expect((await t.app.get(MaintenanceService).run(today)).results.membersReduced).toBe(0);
      expect((await t.app.get(MaintenanceService).run(addDays(today, 20))).results.membersReduced).toBe(1);
      const [soon] = await testDb.db.select({ reducedAt: members.reducedAt, email: members.email, iban: members.iban }).from(members).where(eq(members.id, m.soon));
      expect(soon).toMatchObject({ email: null, iban: null });
      expect(soon.reducedAt).not.toBeNull();
    });

    it('keeps members with a planned exit or a planned return out of the archive', async () => {
      const planned = await insertMember('Geplant', ens.orchestra);
      await exit(planned, addDays(today, 1));
      const leaving = await insertMember('Heute', ens.orchestra);
      await exit(leaving, today);
      const returning = await insertMember('Rückkehr', ens.orchestra);
      await exit(returning, `${year - 20}-01-01`);
      await testDb.db.insert(memberStatusHistory).values({ id: uuidv7(), memberId: returning, statusKey: 'active', validFrom: addDays(today, 5) });

      const listed = (await api('yuna', 'member-archive/list')).body.items.map((i: { id: string }) => i.id);
      expect(listed).toContain(leaving);
      expect(listed).not.toContain(planned);
      expect(listed).not.toContain(returning);

      expect((await api('dora', `member-archive/${planned}/reduce-now`, {})).status).toBe(409);
      expect((await api('dora', `member-archive/${returning}/reduce-now`, {})).status).toBe(409);
      expect((await t.app.get(MaintenanceService).run(today)).results.membersReduced).toBe(0);
      const kept = await testDb.db.select({ reducedAt: members.reducedAt, email: members.email }).from(members).where(inArray(members.id, [planned, returning]));
      expect(kept.every((k) => k.reducedAt === null && k.email !== null)).toBe(true);
      expect((await api('dora', `member-archive/${leaving}/reduce-now`, {})).status).toBe(204);
    });

    it('stores retention settings and prunes old audit entries', async () => {
      expect((await api('oskar', 'member-settings/retention')).status).toBe(403);
      expect((await api('set', 'member-settings/retention/save', { archiveYears: 0, auditMonths: 24, keepOffices: false })).status).toBe(400);
      const saved = await api('set', 'member-settings/retention/save', { archiveYears: 5, auditMonths: 1, keepOffices: true });
      expect(saved.body).toEqual({ archiveYears: 5, auditMonths: 1, keepOffices: true, importRollbackDays: 7 });
      await testDb.db.insert(auditEntries).values({ id: uuidv7(), at: new Date(Date.now() - 90 * 86_400_000), kind: 'read', userId: null, userName: 'Alt', memberId: null, block: 'old', field: null, oldValue: null, newValue: null });
      expect((await t.app.get(MaintenanceService).run(today)).results.auditEntriesPruned).toBe(1);
      expect(await testDb.db.select().from(changeRequests).where(eq(changeRequests.memberId, m.exited))).toEqual([]);
    });
  });
});
