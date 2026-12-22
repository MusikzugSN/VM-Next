import { addDays, type HonorRule } from '@vm-web/shared';
import { and, eq } from 'drizzle-orm';
import { ChecksController } from '../checks/checks.controller';
import { uuidv7 } from '../common/ids/uuid-v7';
import { todayIn } from '../common/time/today';
import { auditEntries, clubSettings, memberEnsembles, members, memberStatusHistory, rules } from '../db/schema';
import { MemberSettingsController } from '../member-settings/member-settings.controller';
import { MemberAchievementsController } from '../members/member-achievements.controller';
import { MembersController } from '../members/members.controller';
import { LibraryBuilder } from '../testing/library-builder';
import { MEMBER_TEST_PROVIDERS, registerMemberResolver } from '../testing/member-providers';
import { ConsentRepository } from '../members-core/consents/consent.repository';
import { createTestApp, type TestApp } from '../testing/test-app';
import { createTestDatabase, TEST_DATABASE_URL, type TestDatabase } from '../testing/test-database';
import { HonorsController } from './honors.controller';

const TIMEZONE = 'Europe/Berlin';
type Who = 'oskar' | 'yuna' | 'wanda' | 'dora' | 'ada' | 'nina' | 'ina' | 'carla' | 'set';

describe.skipIf(!TEST_DATABASE_URL)('Qualifikationen, Ämter und Ehrungen (TEST_DATABASE_URL)', () => {
  let testDb: TestDatabase;
  let t: TestApp;
  const today = todayIn(TIMEZONE);
  const year = Number(today.slice(0, 4));
  const ens = {} as Record<'root' | 'orchestra' | 'youth', string>;
  const ids = {} as Record<Who, string>;
  const m = {} as Record<'anna' | 'jan' | 'yvonne' | 'old', string>;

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

  const insertMember = async (name: string, ensembleIds: string[], activeFrom: string, extra: Partial<typeof members.$inferInsert> = {}) => {
    const id = uuidv7();
    await testDb.db.insert(members).values({ id, memberNumber: `H-${name}`, firstName: name, lastName: 'Ehrung', birthDate: '1970-05-05', ...extra });
    for (const ensembleId of ensembleIds) await testDb.db.insert(memberEnsembles).values({ id: uuidv7(), memberId: id, ensembleId, validFrom: '2000-01-01' });
    await testDb.db.insert(memberStatusHistory).values({ id: uuidv7(), memberId: id, statusKey: 'active', validFrom: activeFrom });
    return id;
  };

  const proposalRule: HonorRule = {
    key: 'verdienstnadel',
    name: 'Verdienstnadel',
    kind: 'proposal',
    awardedBy: 'federation',
    consentRequired: true,
    reason: 'required',
    combinator: 'any',
    conditions: [
      { type: 'office-years', years: 10, offices: ['Vorsitz'] },
      { type: 'age', years: 90 },
    ],
  };

  beforeAll(async () => {
    testDb = await createTestDatabase('honors');
    const b = new LibraryBuilder(testDb.db);
    ens.root = await b.ensemble('Verein', null);
    ens.orchestra = await b.ensemble('Hauptorchester', ens.root);
    ens.youth = await b.ensemble('Jugendorchester', ens.root);
    await testDb.db.insert(clubSettings).values({ clubName: 'Verein' });
    const reader = await b.role('Lesen', ['member.read']);
    const writer = await b.role('Schreiben', ['member.write']);
    const deleter = await b.role('Löschen', ['member.delete']);
    const nothing = await b.role('Nichts', []);
    const inspector = await b.role('Einsicht', ['member.read', 'member.criminal-record-read']);
    const board = await b.role('Vorstand', ['member.write', 'member.criminal-record', 'member.reports']);
    const settings = await b.role('Einstellungen', ['member.settings']);
    ids.oskar = await b.user('Oskar');
    ids.yuna = await b.user('Yuna');
    ids.wanda = await b.user('Wanda');
    ids.dora = await b.user('Dora');
    ids.nina = await b.user('Nina');
    ids.carla = await b.user('Carla');
    ids.set = await b.user('Setzer');
    ids.ina = await b.user('Ina');
    ids.ada = await b.user('Ada', { isAdmin: true });
    await b.member(ids.oskar, ens.orchestra, writer);
    await b.member(ids.yuna, ens.youth, reader);
    await b.member(ids.wanda, ens.youth, writer);
    await b.member(ids.dora, ens.orchestra, deleter);
    await b.member(ids.nina, ens.youth, nothing);
    await b.member(ids.carla, ens.orchestra, board);
    await b.member(ids.ina, ens.orchestra, inspector);
    await b.member(ids.set, ens.youth, settings);

    m.anna = await insertMember('Anna', [ens.orchestra], `${year - 10}-03-01`);
    m.jan = await insertMember('Jan', [ens.orchestra], `${year - 5}-01-01`);
    m.yvonne = await insertMember('Yvonne', [ens.youth], `${year - 10}-06-01`);
    m.old = await insertMember('Alt', [ens.orchestra], `${year - 20}-02-01`);

    t = await createTestApp(
      { controllers: [MembersController, MemberAchievementsController, HonorsController, MemberSettingsController, ChecksController], providers: MEMBER_TEST_PROVIDERS },
      { database: testDb.db, config: { APP_TIMEZONE: TIMEZONE } },
    );
    registerMemberResolver(t);
  });

  afterAll(async () => {
    await t?.close();
    await testDb?.close();
  });

  describe('qualification types (V-15)', () => {
    it('applies the template once and needs member.settings', async () => {
      expect((await api('oskar', 'member-settings/qualification-types')).status).toBe(403);
      const first = await api('set', 'member-settings/qualification-types/apply-template', {});
      expect(first.body.items.map((i: { name: string }) => i.name)).toContain('Juleica');
      const second = await api('set', 'member-settings/qualification-types/apply-template', {});
      expect(second.body.items).toHaveLength(first.body.items.length);
      expect((await api('set', 'member-settings/qualification-types/save', { id: null, name: 'juleica', category: 'X', expires: false, validityMonths: null, reminderMonths: null })).body.code).toBe('name-taken');
      expect((await api('set', 'member-settings/qualification-types/save', { id: null, name: 'Neu', category: 'X', expires: true, validityMonths: null, reminderMonths: null })).status).toBe(400);
    });
  });

  describe('qualifications at the member (V-16)', () => {
    let juleica = '';

    it('records qualifications with state and shows hints in the list', async () => {
      const types = (await api('oskar', `members/${m.anna}/qualifications`)).body.types as Array<{ id: string; name: string }>;
      juleica = types.find((x) => x.name === 'Juleica')?.id ?? '';
      const added = await api('oskar', `members/${m.anna}/add-qualification`, { typeId: juleica, acquiredOn: addDays(today, -1000), validUntil: addDays(today, 30) });
      expect(added.body.items).toMatchObject([{ type: { name: 'Juleica' }, state: 'expiring' }]);
      const list = (await api('oskar', 'members/list?hint=qualification-expiring')).body.items;
      expect(list.map((r: { id: string }) => r.id)).toEqual([m.anna]);
      expect(list[0].hints).toEqual(['missing-required', 'qualification-expiring']);
      const deadlines = (await api('oskar', 'checks/deadlines')).body.items;
      expect(deadlines).toMatchObject([{ kind: 'qualification', label: 'Juleica', member: { id: m.anna }, state: 'expiring', target: 'honors' }]);
    });

    it('takes the latest qualification of a type, so a renewal clears the hint', async () => {
      await api('oskar', `members/${m.anna}/add-qualification`, { typeId: juleica, acquiredOn: today, validUntil: addDays(today, 1000) });
      expect((await api('oskar', 'members/list?hint=qualification-expiring')).body.items).toEqual([]);
      const items = (await api('oskar', `members/${m.anna}/qualifications`)).body.items;
      const old = items.find((q: { validUntil: string }) => q.validUntil === addDays(today, 30));
      const updated = await api('oskar', `members/${m.anna}/qualifications/${old.id}/update`, { acquiredOn: old.acquiredOn, validUntil: addDays(today, -1) });
      expect(updated.body.items.find((q: { id: string }) => q.id === old.id).state).toBe('expired');
      expect((await api('oskar', `members/${m.anna}/qualifications/${old.id}/remove`, {})).body.items).toHaveLength(1);
      const log = await testDb.db.select().from(auditEntries).where(and(eq(auditEntries.memberId, m.anna), eq(auditEntries.block, 'qualifications')));
      expect(log.some((e) => e.field === 'qualification.Juleica.validUntil' && e.newValue === addDays(today, -1))).toBe(true);
    });

    it('checks the rights per member', async () => {
      const matrix: Array<[Who, string, unknown, number]> = [
        ['yuna', `members/${m.anna}/qualifications`, undefined, 404],
        ['yuna', `members/${m.yvonne}/qualifications`, undefined, 200],
        ['yuna', `members/${m.yvonne}/add-qualification`, { typeId: juleica, acquiredOn: today, validUntil: null }, 403],
        ['wanda', `members/${m.yvonne}/add-qualification`, { typeId: uuidv7(), acquiredOn: today, validUntil: null }, 400],
        ['dora', `members/${m.anna}/offices`, undefined, 200],
        ['nina', `members/${m.yvonne}/honors`, undefined, 404],
        ['ada', `members/${m.yvonne}/honors`, undefined, 200],
        ['oskar', `members/${m.anna}/add-office`, { name: 'Vorsitz', validFrom: today, validTo: addDays(today, -1) }, 400],
      ];
      const failures: string[] = [];
      for (const [who, path, body, expected] of matrix) {
        const res = await api(who, path, body);
        if (res.status !== expected) failures.push(`${who} ${path}: ${res.status} (expected ${expected})`);
      }
      expect(failures).toEqual([]);
    });
  });

  describe('criminal record (V-17)', () => {
    const note = { inspectedOn: today, inspectedBy: 'Carla Vorstand', issuedOn: addDays(today, -10), resubmitOn: addDays(today, 20) };

    it('shows notes only with the right to see them, adding them needs its own right', async () => {
      expect((await api('oskar', `members/${m.anna}/add-criminal-record-note`, note)).status).toBe(403);
      expect((await api('oskar', `members/${m.anna}/criminal-record-notes`)).body).toMatchObject({ allowed: false, items: [] });
      const saved = await api('carla', `members/${m.anna}/add-criminal-record-note`, note);
      expect(saved.body.items).toMatchObject([{ inspectedBy: 'Carla Vorstand', recordedBy: 'Carla' }]);
      expect((await api('oskar', `members/${m.anna}/criminal-record-notes`)).body.items).toEqual([]);
      expect((await api('ina', `members/${m.anna}/criminal-record-notes`)).body).toMatchObject({ allowed: true, items: [{}] });
      expect((await api('ina', `members/${m.anna}/add-criminal-record-note`, note)).status).toBe(403);
      expect((await api('carla', 'checks/deadlines')).body.items.some((i: { kind: string }) => i.kind === 'criminal-record')).toBe(true);
      expect((await api('oskar', 'checks/deadlines')).body.items.some((i: { kind: string }) => i.kind === 'criminal-record')).toBe(false);
    });
  });

  describe('offices (V-20)', () => {
    it('records offices and ends them', async () => {
      const added = await api('oskar', `members/${m.jan}/add-office`, { name: 'Vorsitz', validFrom: `${year - 12}-01-01`, validTo: null });
      expect(added.body.items).toMatchObject([{ name: 'Vorsitz', current: true }]);
      const ended = await api('oskar', `members/${m.jan}/offices/${added.body.items[0].id}/end`, { validTo: addDays(today, -1) });
      expect(ended.body.items[0]).toMatchObject({ current: false, validTo: addDays(today, -1) });
      expect(ended.body.suggestions).toContain('Vorsitz');
    });

    it('deletes a wrongly recorded office, only with the right to write the member', async () => {
      const added = await api('oskar', `members/${m.anna}/add-office`, { name: 'Testamt', validFrom: today, validTo: null });
      const id = added.body.items.find((o: { name: string }) => o.name === 'Testamt').id;
      expect((await api('ina', `members/${m.anna}/offices/${id}/remove`, {})).status).toBe(403);
      expect((await api('yuna', `members/${m.anna}/offices/${id}/remove`, {})).status).toBe(404);
      const removed = await api('oskar', `members/${m.anna}/offices/${id}/remove`, {});
      expect(removed.status).toBe(200);
      expect(removed.body.items.some((o: { name: string }) => o.name === 'Testamt')).toBe(false);
      expect((await api('oskar', `members/${m.anna}/offices/${id}/remove`, {})).status).toBe(404);
      const log = await testDb.db.select().from(auditEntries).where(and(eq(auditEntries.memberId, m.anna), eq(auditEntries.block, 'offices')));
      expect(log.some((e) => e.field === 'office.Testamt.validFrom' && e.newValue === null)).toBe(true);
    });
  });

  describe('honors (V-18, V-19)', () => {
    it('lists mandatory honors due this year from the default rules, without interruptions', async () => {
      const due = (await api('oskar', `honors/due?year=${year}`)).body.items as Array<{ member: { id: string }; rule: { key: string }; reachedOn: string; consent: string }>;
      expect(due.find((d) => d.member.id === m.anna)).toMatchObject({ rule: { key: 'bronze' }, reachedOn: `${year}-03-01`, consent: 'missing' });
      expect(due.find((d) => d.member.id === m.old)).toMatchObject({ rule: { key: 'silver' } });
      expect(due.some((d) => d.member.id === m.yvonne)).toBe(false);
      expect((await api('yuna', `honors/due?year=${year}`)).body.items.map((d: { member: { id: string } }) => d.member.id)).toEqual([m.yvonne]);
      expect((await api('nina', `honors/due?year=${year}`)).status).toBe(403);
    });

    it('edits rules in a planned version and previews their effect', async () => {
      expect((await api('oskar', 'member-settings/rules')).status).toBe(403);
      const { key, ...data } = proposalRule;
      const saved = await api('set', 'member-settings/rules/save', { kind: 'honor-rule', key: null, mode: 'from', versionId: null, validFrom: addDays(today, 1), validTo: null, data });
      expect(saved.body.items.some((r: { kind: string; key: string }) => r.kind === 'honor-rule' && r.key === key)).toBe(true);
      const preview = await api('set', 'member-settings/honor-rules/preview', { rule: proposalRule });
      expect(preview.body.years[0]).toEqual({ year, count: 1 });
    });

    it('applies a planned version only from its start (V-18)', async () => {
      expect((await api('oskar', `honors/proposals?year=${year}`)).body.items).toEqual([]);
      await testDb.db.update(rules).set({ validFrom: '2000-01-01' }).where(and(eq(rules.kind, 'honor-rule'), eq(rules.ruleKey, 'verdienstnadel')));
    });

    it('proposes candidates with the fulfilled conditions and records decisions with reason', async () => {
      const proposals = (await api('oskar', `honors/proposals?year=${year}`)).body.items;
      expect(proposals).toMatchObject([{ member: { id: m.jan }, rule: { key: 'verdienstnadel', reason: 'required' }, state: 'open', reachedOn: `${year - 2}-01-01` }]);
      const due = ((await api('oskar', `honors/due?year=${year}`)).body.items as Array<{ canWrite: boolean; consent: string }>).filter((d) => d.canWrite);
      expect((await api('oskar', 'checks/summary')).body.honors).toEqual({ year, due: due.length, withoutConsent: due.filter((d) => d.consent === 'missing').length, proposals: 1 });
      expect(due.some((d) => d.consent === 'missing')).toBe(true);
      const id = proposals[0].id;
      expect((await api('oskar', `honors/proposals/${id}/decide`, { decision: 'agm', reason: null })).status).toBe(400);
      expect((await api('yuna', `honors/proposals/${id}/decide`, { decision: 'agm', reason: 'x' })).status).toBe(403);
      expect((await api('oskar', `honors/proposals/${id}/decide`, { decision: 'agm', reason: 'JHV' })).body.items).toMatchObject([{ state: 'agm', reason: 'JHV' }]);
      expect((await api('oskar', `honors/proposals/${id}/decide`, { decision: 'later', reason: 'Nächstes Jahr' })).body.items).toEqual([]);
      expect((await api('oskar', `honors/proposals?year=${year + 1}`)).body.items).toHaveLength(1);
      const log = await testDb.db.select().from(auditEntries).where(and(eq(auditEntries.memberId, m.jan), eq(auditEntries.field, `proposal.verdienstnadel.${year}`)));
      expect(log.map((e) => [e.oldValue, e.newValue])).toEqual([
        [null, 'agm'],
        ['agm', 'later'],
      ]);
    });

    it('makes an approved proposal due', async () => {
      const id = `verdienstnadel.${m.jan}.${year + 1}`;
      await api('oskar', `honors/proposals/${id}/decide`, { decision: 'approve', reason: 'Vorstand' });
      expect((await api('oskar', `honors/due?year=${year + 1}`)).body.items.find((d: { member: { id: string } }) => d.member.id === m.jan)).toMatchObject({ fromProposal: true, rule: { key: 'verdienstnadel' } });
    });

    it('awards honors once and leaves members without consent out of the export for the federation', async () => {
      const awarded = await api('oskar', 'honors/award', { items: [{ memberId: m.anna, ruleKey: 'bronze' }], awardedOn: today, occasion: 'Sommerfest' });
      expect(awarded.body.items).toMatchObject([{ member: { id: m.anna }, name: 'Bronzene Ehrennadel', consent: 'missing', occasion: 'Sommerfest' }]);
      expect((await api('oskar', 'honors/award', { items: [{ memberId: m.anna, ruleKey: 'bronze' }], awardedOn: today, occasion: null })).status).toBe(409);
      expect((await api('oskar', 'honors/award', { items: [{ memberId: m.yvonne, ruleKey: 'bronze' }], awardedOn: today, occasion: null })).status).toBe(400);
      expect((await api('oskar', `honors/due?year=${year}`)).body.items.some((d: { member: { id: string } }) => d.member.id === m.anna)).toBe(false);
      const honors = (await api('oskar', `members/${m.anna}/honors`)).body;
      expect(honors.received).toMatchObject([{ name: 'Bronzene Ehrennadel' }]);
      expect(honors.upcoming[0]).toMatchObject({ ruleKey: 'silver', reachedOn: `${year + 10}-03-01`, due: false });

      expect((await api('oskar', `honors/export?year=${year}&format=xlsx`)).status).toBe(403);
      await testDb.db.delete(auditEntries);
      const all = await api('carla', `honors/export?year=${year}&format=xlsx`);
      expect(all.status).toBe(200);
      expect(all.type).toContain('spreadsheetml');
      const exports = await testDb.db.select().from(auditEntries).where(eq(auditEntries.kind, 'export'));
      expect(exports.map((e) => e.memberId)).toContain(m.anna);
      await testDb.db.delete(auditEntries);
      expect((await api('carla', `honors/export?year=${year}&format=pdf&target=association`)).type).toContain('pdf');
      const association = await testDb.db.select().from(auditEntries).where(eq(auditEntries.kind, 'export'));
      expect(association.map((e) => e.memberId)).not.toContain(m.anna);
    });

    it('records and removes a manual honor at the member', async () => {
      const added = await api('oskar', `members/${m.jan}/add-honor`, { ruleKey: null, name: 'Ehrenbrief', awardedBy: 'club', awardedOn: today, occasion: null });
      const honor = added.body.received.find((h: { name: string }) => h.name === 'Ehrenbrief');
      expect(honor).toBeDefined();
      expect((await api('oskar', `members/${m.jan}/honors/${honor.id}/remove`, {})).body.received.some((h: { name: string }) => h.name === 'Ehrenbrief')).toBe(false);
    });

    it('filters members with open consents and returns all ids of a filtered list', async () => {
      expect((await api('oskar', 'members/list-ids?hint=open-consents')).body).toEqual({ ids: [], total: 0 });
      await t.app.get(ConsentRepository).createType({ name: 'Fotos', effects: ['photo-list'], text: 'Fotos dürfen erscheinen.', validFrom: '2020-01-01' });
      const page = (await api('oskar', 'members/list?hint=open-consents&limit=1')).body;
      const all = (await api('oskar', 'members/list-ids?hint=open-consents')).body;
      expect(all.total).toBeGreaterThan(1);
      expect(all.ids).toHaveLength(all.total);
      expect(all.ids[0]).toBe(page.items[0].id);
      expect(all.ids).toContain(m.anna);
      expect((await api('oskar', 'members/list-ids')).body.total).toBe(all.total);
    });
  });
});
