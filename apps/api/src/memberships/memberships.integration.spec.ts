import { addDays, nextReferenceDay, referenceDayFor, type YearEndCase } from '@vm-web/shared';
import { and, eq } from 'drizzle-orm';
import { ChecksController } from '../checks/checks.controller';
import { uuidv7 } from '../common/ids/uuid-v7';
import { todayIn } from '../common/time/today';
import { auditEntries, clubMembershipMembers, clubMemberships, clubMembershipModels, clubSettings, memberEnsembles, members, memberSettings, memberStatusHistory, rules } from '../db/schema';
import { MembersController } from '../members/members.controller';
import { LibraryBuilder } from '../testing/library-builder';
import { MEMBER_TEST_PROVIDERS, registerMemberResolver } from '../testing/member-providers';
import { createTestApp, type TestApp } from '../testing/test-app';
import { createTestDatabase, TEST_DATABASE_URL, type TestDatabase } from '../testing/test-database';
import { MembershipsController } from './memberships.controller';

const TIMEZONE = 'Europe/Berlin';
type Who = 'oskar' | 'yuna' | 'wanda' | 'dora' | 'ada' | 'nina' | 'mix' | 'clara';

describe.skipIf(!TEST_DATABASE_URL)('Mitgliedschaften und Prüfungen (TEST_DATABASE_URL)', () => {
  let testDb: TestDatabase;
  let t: TestApp;
  const today = todayIn(TIMEZONE);
  const firstYear = Number(today.slice(0, 4)) - 6;
  const S = nextReferenceDay(today, '01-01');
  const yearsBefore = (date: string, years: number) => {
    const target = `${Number(date.slice(0, 4)) - years}${date.slice(4)}`;
    return addDays(target, 0) === target ? target : addDays(target, -1);
  };
  const ens = {} as Record<'root' | 'orchestra' | 'youth', string>;
  const ids = {} as Record<Who, string>;
  const m = {} as Record<'anna' | 'jan' | 'tom' | 'yvonne' | 'uwe' | 'lone' | 'p1' | 'p2' | 'jonas' | 'karin' | 'kurt' | 'lisa' | 'nobody', string>;
  let family = '';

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
    return { status: res.status, body: text ? JSON.parse(text) : undefined };
  };

  const insertMember = async (name: string, ensembleIds: string[], extra: Partial<typeof members.$inferInsert> = {}) => {
    const id = uuidv7();
    await testDb.db.insert(members).values({ id, memberNumber: `M-${name}`, firstName: name, lastName: 'Becker', birthDate: '1980-05-05', ...extra });
    for (const ensembleId of ensembleIds) await testDb.db.insert(memberEnsembles).values({ id: uuidv7(), memberId: id, ensembleId, validFrom: `${firstYear}-01-01` });
    await testDb.db.insert(memberStatusHistory).values({ id: uuidv7(), memberId: id, statusKey: 'active', validFrom: `${firstYear}-01-01` });
    return id;
  };

  const yearEnd = async (who: Who = 'oskar'): Promise<YearEndCase[]> => (await api(who, 'checks/year-end')).body.items;

  beforeAll(async () => {
    testDb = await createTestDatabase('memberships');
    const b = new LibraryBuilder(testDb.db);
    ens.root = await b.ensemble('Verein', null);
    ens.orchestra = await b.ensemble('Hauptorchester', ens.root);
    ens.youth = await b.ensemble('Jugendorchester', ens.root);
    await testDb.db.insert(clubSettings).values({ clubName: 'Verein' });
    await testDb.db.insert(memberSettings).values({ id: 1, yearEndCheckFrom: today.slice(5) === '02-29' ? '02-28' : today.slice(5) });
    const reader = await b.role('Lesen', ['member.read']);
    const writer = await b.role('Schreiben', ['member.create', 'member.write']);
    const deleter = await b.role('Löschen', ['member.delete']);
    const nothing = await b.role('Nichts', []);
    ids.oskar = await b.user('Oskar');
    ids.yuna = await b.user('Yuna');
    ids.wanda = await b.user('Wanda');
    ids.dora = await b.user('Dora');
    ids.nina = await b.user('Nina');
    ids.mix = await b.user('Mix');
    ids.ada = await b.user('Ada', { isAdmin: true });
    ids.clara = await b.user('Clara');
    await b.member(ids.oskar, ens.orchestra, writer);
    await b.member(ids.yuna, ens.youth, reader);
    await b.member(ids.wanda, ens.youth, writer);
    await b.member(ids.dora, ens.orchestra, deleter);
    await b.member(ids.nina, ens.youth, nothing);
    await b.member(ids.mix, ens.orchestra, reader);
    await b.member(ids.mix, ens.youth, writer);
    await b.member(ids.clara, ens.root, await b.role('Anträge', ['member.applications']));

    m.anna = await insertMember('Anna', [ens.orchestra]);
    m.jan = await insertMember('Jan', [ens.orchestra]);
    m.tom = await insertMember('Tom', [ens.orchestra], { birthDate: yearsBefore(S, 18) });
    m.yvonne = await insertMember('Yvonne', [ens.youth], { birthDate: yearsBefore(today, 9) });
    m.uwe = await insertMember('Uwe', [ens.orchestra]);
    m.lone = await insertMember('Lone', [ens.youth]);
    m.p1 = await insertMember('Para1', [ens.orchestra]);
    m.p2 = await insertMember('Para2', [ens.orchestra]);
    m.jonas = await insertMember('Jonas', [ens.orchestra], { lastName: 'Weber', birthDate: yearsBefore(S, 18) });
    m.karin = await insertMember('Karin', [ens.orchestra], { lastName: 'Weiss' });
    m.kurt = await insertMember('Kurt', [ens.orchestra], { lastName: 'Weiss' });
    m.lisa = await insertMember('Lisa', [ens.orchestra], { lastName: 'Graf', birthDate: yearsBefore(today, 21), trainingProofOn: addDays(today, -300), trainingProofUntil: [addDays(today, 10), addDays(S, -1)].sort()[0] });
    m.nobody = await insertMember('Ohne', [ens.orchestra], { lastName: 'Daten', birthDate: null });

    t = await createTestApp(
      { controllers: [MembersController, MembershipsController, ChecksController], providers: MEMBER_TEST_PROVIDERS },
      { database: testDb.db, config: { APP_TIMEZONE: TIMEZONE } },
    );
    registerMemberResolver(t);
  });

  afterAll(async () => {
    await t?.close();
    await testDb?.close();
  });

  describe('membership of a member (V-9)', () => {
    it('shows no membership for members from slice 2 and creates one on request', async () => {
      expect((await api('oskar', `members/${m.anna}/membership`)).body).toMatchObject({ membership: null, canWrite: true });
      const created = await api('oskar', `members/${m.anna}/create-membership`, { modelKey: 'family', from: `${firstYear}-01-01` });
      expect(created.status).toBe(200);
      family = created.body.membership.id;
      expect(created.body.membership).toMatchObject({ model: { key: 'family', isGroup: true }, payer: { kind: 'member', id: m.anna } });
      expect((await api('oskar', `members/${m.anna}/create-membership`, { modelKey: 'active', from: `${firstYear + 1}-01-01` })).body.code).toBe('membership-overlap');
      expect((await api('oskar', `members/${m.anna}/create-membership`, { modelKey: 'unknown', from: `${firstYear + 1}-01-01` })).status).toBe(400);
    });

    it('offers the training proof by age and starts the first membership at the entry date (V-10, V-12)', async () => {
      let person = 0;
      const of = async (extra: Partial<typeof members.$inferInsert>) => (await api('oskar', `members/${await insertMember(`Alter${++person}`, [ens.orchestra], extra)}/membership`)).body;
      expect((await of({ birthDate: yearsBefore(today, 14) })).proofApplicable).toBe(false);
      expect((await of({ birthDate: yearsBefore(today, 20), entryDate: `${firstYear - 1}-05-01` }))).toMatchObject({ proofApplicable: true, defaultFrom: `${firstYear - 1}-05-01` });
      expect((await of({ birthDate: yearsBefore(today, 55), entryDate: addDays(today, 1) }))).toMatchObject({ proofApplicable: false, defaultFrom: today });
      expect((await of({ birthDate: yearsBefore(today, 55), trainingProofOn: `${firstYear}-01-01`, trainingProofUntil: `${firstYear}-12-31` })).proofApplicable).toBe(true);
      await testDb.db.update(members).set({ entryDate: '2010-01-01' }).where(eq(members.id, m.anna));
      expect((await api('oskar', `members/${m.anna}/membership`)).body.defaultFrom).toBe(today);
    });

    it('adds persons and moves them out of their previous membership', async () => {
      await api('oskar', `members/${m.jan}/create-membership`, { modelKey: 'active', from: `${firstYear}-01-01` });
      const added = await api('oskar', `memberships/${family}/add-person`, { memberId: m.jan, from: `${firstYear + 1}-01-01` });
      expect(added.status).toBe(200);
      const janRows = await testDb.db.select().from(clubMembershipMembers).where(eq(clubMembershipMembers.memberId, m.jan));
      expect(janRows.map((r) => [r.validFrom, r.validTo]).sort()).toEqual([
        [`${firstYear}-01-01`, `${firstYear}-12-31`],
        [`${firstYear + 1}-01-01`, null],
      ]);
      expect((await api('oskar', `memberships/${family}/add-person`, { memberId: m.tom, from: `${firstYear + 1}-01-01` })).status).toBe(200);
      expect((await api('ada', `memberships/${family}/add-person`, { memberId: m.yvonne, from: `${firstYear + 2}-01-01` })).status).toBe(200);
      const detail = (await api('oskar', `memberships/${family}/detail`)).body;
      expect(detail.occupancy).toMatchObject({ adults: 2, children: 2, maxAdults: 2, maxChildren: 3, breaches: [] });
      expect(detail.nextOccupancy).toMatchObject({ referenceDay: S, adults: 3, children: 1, breaches: ['adults'] });
    });
  });

  describe('permissions and masking (V-56)', () => {
    it('answers per ensemble, without permission, write without delete and admin', async () => {
      const matrix: Array<[Who, string, unknown, number]> = [
        ['oskar', `memberships/${family}/detail`, undefined, 200],
        ['dora', `memberships/${family}/detail`, undefined, 200],
        ['yuna', `memberships/${family}/detail`, undefined, 200],
        ['ada', `memberships/${family}/detail`, undefined, 200],
        ['nina', `memberships/${family}/detail`, undefined, 403],
        ['oskar', `memberships/${uuidv7()}/detail`, undefined, 404],
        ['yuna', `memberships/${family}/override-limit`, { reason: 'x' }, 403],
        ['yuna', 'memberships/group-search', undefined, 403],
        ['oskar', 'memberships/group-search', undefined, 200],
        ['oskar', `memberships/${family}/add-person`, { memberId: m.lone, from: today }, 400],
        ['oskar', `members/${m.lone}/membership`, undefined, 404],
        ['yuna', `members/${m.yvonne}/membership`, undefined, 200],
        ['yuna', `members/${m.yvonne}/record-training-proof`, { provedOn: today, until: today }, 403],
        ['yuna', 'checks/summary', undefined, 403],
        ['nina', 'checks/year-end', undefined, 403],
        ['dora', 'checks/data-quality', undefined, 200],
        ['oskar', 'checks/deadlines', undefined, 200],
        ['ada', 'checks/summary', undefined, 200],
      ];
      const orchi = await insertMember('Orchi', [ens.orchestra], { lastName: 'Allein' });
      const uwes = uuidv7();
      await testDb.db.insert(clubMemberships).values({ id: uwes });
      await testDb.db.insert(clubMembershipModels).values({ id: uuidv7(), membershipId: uwes, modelKey: 'active', validFrom: `${firstYear}-01-01` });
      await testDb.db.insert(clubMembershipMembers).values({ id: uuidv7(), membershipId: uwes, memberId: orchi, validFrom: `${firstYear}-01-01` });
      matrix.push(['mix', `memberships/${uwes}/add-person`, { memberId: m.lone, from: today }, 403]);
      const failures: string[] = [];
      for (const [who, path, body, expected] of matrix) {
        const res = await api(who, path, body);
        if (res.status !== expected) failures.push(`${who} ${path}: ${res.status} (expected ${expected})`);
      }
      expect(failures).toEqual([]);
    });

    it('shows unreadable persons without name', async () => {
      const oskar = (await api('oskar', `memberships/${family}/detail`)).body;
      expect(oskar.persons.filter((p: { visible: boolean }) => !p.visible)).toHaveLength(1);
      expect(JSON.stringify(oskar)).not.toContain('Yvonne');
      const yuna = (await api('yuna', `memberships/${family}/detail`)).body;
      expect(yuna.persons.filter((p: { visible: boolean }) => p.visible).map((p: { name: string }) => p.name)).toEqual(['Yvonne Becker']);
      expect(yuna.payer).toEqual({ kind: 'member', id: null, name: null });
      expect(yuna.canWrite).toBe(false);
    });

    it('logs one read entry per readable person', async () => {
      await testDb.db.delete(auditEntries);
      await api('oskar', `memberships/${family}/detail`);
      const reads = await testDb.db.select().from(auditEntries).where(eq(auditEntries.block, 'membership'));
      expect(reads.map((r) => r.memberId).sort()).toEqual([m.anna, m.jan, m.tom].sort());
      expect(reads.every((r) => r.kind === 'read' && r.userName === 'Oskar')).toBe(true);
    });
  });

  describe('limits (V-11)', () => {
    it('rejects a person beyond the limit and suggests an own membership', async () => {
      const res = await api('oskar', `memberships/${family}/add-person`, { memberId: m.uwe, from: today });
      expect(res).toMatchObject({ status: 409, body: { code: 'membership-limit-exceeded', errors: [{ path: '/occupancy/adults' }] } });
      expect(await testDb.db.select().from(clubMembershipMembers).where(eq(clubMembershipMembers.memberId, m.uwe))).toEqual([]);
    });

    it('finds group memberships with fits or full for a person', async () => {
      const adult = (await api('oskar', `memberships/group-search?memberId=${m.uwe}`)).body;
      expect(adult).toMatchObject({ role: 'adult', items: [{ membershipId: family, fits: false, adults: 2, hiddenCount: 1 }] });
      const child = (await api('oskar', `memberships/group-search?birthDate=${yearsBefore(today, 5)}&q=Anna`)).body;
      expect(child.items).toMatchObject([{ membershipId: family, fits: true }]);
      expect((await api('oskar', 'memberships/group-search?q=Niemand')).body.items).toEqual([]);
    });

    it('lets only one of two parallel additions pass', async () => {
      const second = (await api('oskar', `members/${m.p1}/create-membership`, { modelKey: 'family', from: `${firstYear}-01-01` })).body.membership.id;
      const results = await Promise.all([m.p2, m.uwe].map((memberId) => api('oskar', `memberships/${second}/add-person`, { memberId, from: today })));
      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
      const open = await testDb.db.select().from(clubMembershipMembers).where(eq(clubMembershipMembers.membershipId, second));
      expect(open).toHaveLength(2);
    });

    it('overrides the limit with a reason and logs it', async () => {
      await testDb.db.delete(auditEntries);
      const res = await api('oskar', `memberships/${family}/override-limit`, { reason: 'Beschluss Vorstand' });
      expect(res.body.limitOverride).toMatchObject({ reason: 'Beschluss Vorstand', by: 'Oskar' });
      const log = await testDb.db.select().from(auditEntries).where(and(eq(auditEntries.field, 'membership.limitOverride'), eq(auditEntries.memberId, m.anna)));
      expect(log).toMatchObject([{ kind: 'change', oldValue: null, newValue: 'Beschluss Vorstand' }]);
      expect(res.body.nextOccupancy.breaches).toEqual([]);
    });

    it('logs a model change for the former persons when everyone has left', async () => {
      const former = await insertMember('Frieda', [ens.orchestra], { lastName: 'Alt' });
      const membershipId = uuidv7();
      await testDb.db.insert(clubMemberships).values({ id: membershipId });
      await testDb.db.insert(clubMembershipModels).values({ id: uuidv7(), membershipId, modelKey: 'active', validFrom: `${firstYear}-01-01` });
      await testDb.db.insert(clubMembershipMembers).values({ id: uuidv7(), membershipId, memberId: former, validFrom: `${firstYear}-01-01`, validTo: `${firstYear + 1}-12-31` });
      await testDb.db.delete(auditEntries);
      expect((await api('oskar', `memberships/${membershipId}/change-model`, { modelKey: 'passive', from: today })).status).toBe(200);
      const log = await testDb.db.select().from(auditEntries).where(eq(auditEntries.block, 'membership'));
      expect(log.map((e) => [e.memberId, e.field])).toEqual(
        expect.arrayContaining([
          [former, 'membership.model'],
          [former, 'membership.modelFrom'],
        ]),
      );
      expect(log.every((e) => e.memberId === former)).toBe(true);
    });

    it('checks the limits of a new model, ignoring the override', async () => {
      expect((await api('oskar', `memberships/${family}/change-model`, { modelKey: 'active', from: today })).body.code).toBe('membership-limit-exceeded');
      expect((await api('oskar', `memberships/${family}/change-model`, { modelKey: 'unknown', from: today })).status).toBe(400);
      expect((await api('oskar', `memberships/${family}/change-model`, { modelKey: 'family', from: `${firstYear - 1}-01-01` })).status).toBe(400);
      await testDb.db.update(clubMemberships).set({ limitOverrideReason: null, limitOverrideAt: null, limitOverrideBy: null });
    });

    it('sets the payer to a member of the group or a guardian without membership (V-14)', async () => {
      expect((await api('oskar', `memberships/${family}/set-payer`, { kind: 'member', id: m.jan })).body.payer).toMatchObject({ id: m.jan, name: 'Jan Becker' });
      expect((await api('oskar', `memberships/${family}/set-payer`, { kind: 'member', id: m.uwe })).status).toBe(400);
      await api('oskar', `members/${m.tom}/add-guardian`, { kind: 'person', firstName: 'Petra', lastName: 'Becker', phone: null, email: null });
      const detail = (await api('oskar', `memberships/${family}/detail`)).body;
      const guardian = detail.payerOptions.find((o: { kind: string }) => o.kind === 'guardian');
      expect(guardian).toMatchObject({ name: 'Petra Becker' });
      expect((await api('oskar', `memberships/${family}/set-payer`, { kind: 'guardian', id: guardian.id })).body.payer).toMatchObject({ kind: 'guardian', name: 'Petra Becker' });
    });
  });

  describe('year end (V-13, V-46)', () => {
    it('reports a person who becomes adult with training exception and own membership', async () => {
      const cases = await yearEnd();
      const tom = cases.find((c) => c.kind === 'limit-exceeded' && c.person?.id === m.tom);
      expect(tom).toMatchObject({ referenceDay: S, values: { adults: 3, maxAdults: 2, age: 18 }, membership: { id: family, hiddenCount: 1 } });
      expect(tom?.actions.map((a) => a.action)).toEqual(['training-exception', 'own-membership']);
      expect(tom?.actions[1]).toMatchObject({ modelKey: 'active' });
      expect((await api('oskar', `memberships/${family}/detail`)).body.hints.map((h: YearEndCase) => h.id)).toContain(tom?.id);
    });

    it('counts a proof that is valid on the reference day as training', async () => {
      await api('oskar', `members/${m.tom}/record-training-proof`, { provedOn: today, until: S });
      expect((await yearEnd()).some((c) => c.person?.id === m.tom)).toBe(false);
      await api('oskar', `members/${m.tom}/record-training-proof`, { provedOn: today, until: addDays(S, -1) });
      const tom = (await yearEnd()).find((c) => c.person?.id === m.tom);
      expect(tom?.actions.map((a) => a.action)).toEqual(['proof-recorded', 'own-membership']);
    });

    it('gives a person an own membership from the reference day', async () => {
      const tom = (await yearEnd()).find((c) => c.person?.id === m.tom);
      const res = await api('oskar', `checks/year-end/${tom?.id}/resolve`, { action: 'own-membership' });
      expect(res.status).toBe(200);
      expect(res.body.items.some((c: YearEndCase) => c.id === tom?.id)).toBe(false);
      const rows = await testDb.db.select().from(clubMembershipMembers).where(eq(clubMembershipMembers.memberId, m.tom));
      expect(rows.map((r) => [r.validFrom, r.validTo]).sort()).toEqual([
        [`${firstYear + 1}-01-01`, addDays(S, -1)],
        [S, null],
      ]);
      expect((await api('oskar', `checks/year-end/${tom?.id}/resolve`, { action: 'own-membership' })).status).toBe(404);
    });

    it('reports a statute violation that already applies today and resolves it from today', async () => {
      const lastReference = referenceDayFor(today, '01-01');
      const ole = await insertMember('Ole', [ens.orchestra], { lastName: 'Alt', birthDate: yearsBefore(lastReference, 19) });
      const pia = await insertMember('Pia', [ens.orchestra], { lastName: 'Neu', birthDate: addDays(yearsBefore(lastReference, 18), 1) });
      const oles = (await api('oskar', `members/${ole}/create-membership`, { modelKey: 'youth', from: `${firstYear}-01-01` })).body.membership;
      await api('oskar', `members/${pia}/create-membership`, { modelKey: 'youth', from: `${firstYear}-01-01` });
      const cases = await yearEnd();
      const now = cases.filter((c) => c.person?.id === ole);
      expect(now).toMatchObject([{ kind: 'model-outgrown', current: true, referenceDay: today }]);
      expect(cases.find((c) => c.person?.id === pia)).toMatchObject({ kind: 'model-outgrown', current: false, referenceDay: S });
      expect(cases.findIndex((c) => c.person?.id === ole)).toBeLessThan(cases.findIndex((c) => c.person?.id === pia));
      expect((await api('oskar', `checks/year-end/${now[0].id}/resolve`, { action: 'switch-model' })).status).toBe(200);
      const models = await testDb.db.select().from(clubMembershipModels).where(eq(clubMembershipModels.membershipId, oles.id));
      expect(models.map((r) => [r.modelKey, r.validFrom, r.validTo]).sort()).toEqual([
        ['active', today, null],
        ['youth', `${firstYear}-01-01`, addDays(today, -1)],
      ]);
      expect((await yearEnd()).some((c) => c.person?.id === ole)).toBe(false);
    });

    it('switches a single model that someone outgrows', async () => {
      const created = (await api('oskar', `members/${m.jonas}/create-membership`, { modelKey: 'youth', from: `${firstYear}-01-01` })).body.membership;
      expect(created.model.isGroup).toBe(false);
      const jonas = (await yearEnd()).find((c) => c.kind === 'model-outgrown' && c.person?.id === m.jonas);
      expect(jonas).toMatchObject({ person: { id: m.jonas }, values: { successor: 'Aktiv' }, actions: [{ action: 'switch-model', modelKey: 'active' }] });
      expect((await api('oskar', `checks/year-end/${jonas?.id}/resolve`, { action: 'own-membership' })).status).toBe(400);
      expect((await api('oskar', `checks/year-end/${jonas?.id}/resolve`, { action: 'switch-model' })).status).toBe(200);
      const models = await testDb.db.select().from(clubMembershipModels).where(eq(clubMembershipModels.membershipId, created.id));
      expect(models.map((r) => [r.modelKey, r.validFrom, r.validTo]).sort()).toEqual([
        ['active', S, null],
        ['youth', `${firstYear}-01-01`, addDays(S, -1)],
      ]);
    });

    it('reports a group with only one person left after an exit', async () => {
      const weiss = (await api('oskar', `members/${m.karin}/create-membership`, { modelKey: 'family', from: `${firstYear}-01-01` })).body.membership.id;
      await api('oskar', `memberships/${weiss}/add-person`, { memberId: m.kurt, from: `${firstYear}-01-01` });
      await testDb.db.insert(memberStatusHistory).values({ id: uuidv7(), memberId: m.kurt, statusKey: 'exited', validFrom: S });
      const single = (await yearEnd()).find((c) => c.membership.id === weiss);
      expect(single).toMatchObject({ kind: 'single-remaining', person: { id: m.karin }, actions: [{ action: 'switch-model', modelKey: 'active' }] });
    });

    it('reports expiring proofs and records a new one', async () => {
      const graf = (await api('oskar', `members/${m.lisa}/create-membership`, { modelKey: 'family', from: `${firstYear}-01-01` })).body.membership.id;
      await api('oskar', `memberships/${graf}/add-person`, { memberId: m.p2, from: `${firstYear}-01-01` });
      const lisa = (await yearEnd()).find((c) => c.kind === 'proof-expiring' && c.person?.id === m.lisa);
      expect(lisa).toBeDefined();
      expect((await api('oskar', 'checks/deadlines')).body.items.filter((i: { member: { id: string } }) => i.member.id === m.lisa)).toMatchObject([{ kind: 'training-proof', state: 'expiring' }]);
      await api('oskar', `checks/year-end/${lisa?.id}/resolve`, { action: 'proof-recorded' });
      expect((await api('oskar', `members/${m.lisa}/membership`)).body.trainingProof).toMatchObject({ provedOn: today });
    });

    it('calculates with the version that is valid on the reference day', async () => {
      const first = await insertMember('Erste', [ens.orchestra]);
      const fam = (await api('oskar', `members/${first}/create-membership`, { modelKey: 'family', from: today })).body.membership.id;
      const third = await insertMember('Dritte', [ens.orchestra]);
      const minor = await insertMember('Kind', [ens.orchestra], { birthDate: yearsBefore(S, 18) });
      await api('oskar', `memberships/${fam}/add-person`, { memberId: third, from: today });
      await api('oskar', `memberships/${fam}/add-person`, { memberId: minor, from: today });
      expect((await yearEnd()).some((c) => c.membership.id === fam && c.kind === 'limit-exceeded')).toBe(true);
      const [family] = await testDb.db.select().from(rules).where(and(eq(rules.kind, 'model'), eq(rules.ruleKey, 'family')));
      await testDb.db.update(rules).set({ validTo: addDays(S, -1) }).where(eq(rules.id, family.id));
      await testDb.db.insert(rules).values({ id: uuidv7(), kind: 'model', ruleKey: 'family', validFrom: S, validTo: null, data: { ...(family.data as object), group: { maxAdults: 3, maxChildren: 3 } } });
      expect((await yearEnd()).some((c) => c.membership.id === fam && c.kind === 'limit-exceeded')).toBe(false);
    });
  });

  describe('data quality and counts (V-42)', () => {
    it('lists missing data, minors without guardian and members without membership', async () => {
      const minor = await insertMember('Mina', [ens.orchestra], { birthDate: yearsBefore(today, 10), email: 'kaputt' });
      const items = (await api('oskar', 'checks/data-quality')).body.items as Array<{ kind: string; member: { id: string }; fields: string[]; target: string }>;
      const of = (id: string) => items.filter((i) => i.member.id === id).map((i) => i.kind);
      expect(of(minor).sort()).toEqual(['invalid-email', 'minor-without-guardian', 'missing-fields', 'no-membership']);
      expect(items.find((i) => i.member.id === m.nobody && i.kind === 'missing-fields')?.fields).toContain('birthDate');
      expect(of(m.anna)).toEqual(['missing-fields']);
      expect(items.some((i) => i.member.id === m.yvonne)).toBe(false);
    });

    it('counts the open tasks per tile and in total for the sidebar', async () => {
      const summary = (await api('oskar', 'checks/summary')).body;
      const quality = (await api('oskar', 'checks/data-quality')).body.items as Array<{ kind: string }>;
      const deadlines = (await api('oskar', 'checks/deadlines')).body.items as Array<{ state: string }>;
      const violations = (await yearEnd()).length;
      expect(summary.requests).toEqual({ applications: null, changes: 0 });
      expect(summary.dataQuality['missing-fields']).toBe(quality.filter((i) => i.kind === 'missing-fields').length);
      expect(summary.deadlines).toEqual({ expired: deadlines.filter((i) => i.state === 'expired').length, expiring: deadlines.filter((i) => i.state === 'expiring').length });
      const v = summary.violations;
      expect(v.limit.current + v.limit.upcoming + v.model.current + v.model.upcoming + v.proof.current + v.proof.upcoming).toBe(violations);
      const counts = (await api('oskar', 'members/nav-counts')).body;
      expect(summary.honors).toMatchObject({ year: Number(today.slice(0, 4)), withoutConsent: 0 });
      expect(counts.tasks).toBe(violations + quality.length + deadlines.length + summary.honors.due + summary.honors.proposals + summary.forms.open + summary.forms.expired);
      expect(counts.tasks).toBeGreaterThan(0);
      expect((await api('yuna', 'members/nav-counts')).body).toEqual({ tasks: null });
    });

    it('shows only the requests tile to someone who may only handle applications', async () => {
      expect((await api('clara', 'checks/summary')).body).toEqual({ requests: { applications: 0, changes: null }, violations: null, dataQuality: null, deadlines: null, honors: null, forms: null });
      expect((await api('clara', 'members/nav-counts')).body).toEqual({ tasks: 0 });
      expect((await api('clara', 'checks/year-end')).status).toBe(403);
    });

    it('filters the member list by model and shows it', async () => {
      const rows = (await api('oskar', 'members/list?modelId=family')).body.items as Array<{ id: string; model: { key: string } }>;
      expect(rows.map((r) => r.id)).toContain(m.anna);
      expect(rows.every((r) => r.model.key === 'family')).toBe(true);
    });
  });

  describe('create with membership (V-11)', () => {
    const person = (firstName: string, extra: Record<string, unknown> = {}) => ({
      firstName,
      lastName: 'Neu',
      birthDate: null,
      gender: null,
      email: null,
      phone: null,
      street: null,
      postalCode: null,
      city: null,
      entryDate: today,
      ensembleIds: [ens.orchestra],
      statusKey: 'active',
      guardians: [],
      ...extra,
    });

    it('creates a new membership or joins an existing one and rolls back beyond the limit', async () => {
      expect((await api('oskar', 'members/create-form')).body.models.map((x: { key: string }) => x.key)).toContain('family');
      const single = await api('oskar', 'members/create', person('Einzel', { membership: { kind: 'new', modelKey: 'active' } }));
      expect((await api('oskar', `members/${single.body.id}/membership`)).body.membership.model.key).toBe('active');
      const joined = await api('oskar', 'members/create', person('Kind', { birthDate: yearsBefore(today, 30), membership: { kind: 'join', membershipId: family } }));
      expect(joined).toMatchObject({ status: 409, body: { code: 'membership-limit-exceeded' } });
      expect(await testDb.db.select().from(members).where(eq(members.firstName, 'Kind')).then((r) => r.filter((x) => x.lastName === 'Neu'))).toEqual([]);
      expect((await api('wanda', 'members/create', person('Fremd', { ensembleIds: [ens.youth], membership: { kind: 'join', membershipId: uuidv7() } }))).status).toBe(400);
    });
  });
});
