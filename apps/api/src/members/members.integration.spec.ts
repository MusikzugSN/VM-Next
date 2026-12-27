import { addDays, earliestExitDate } from '@vm-web/shared';
import { and, eq } from 'drizzle-orm';
import { uuidv7 } from '../common/ids/uuid-v7';
import { todayIn } from '../common/time/today';
import { auditEntries, clubSettings, memberEnsembles, memberRelations, members, memberStatusHistory, users } from '../db/schema';
import { LibraryBuilder } from '../testing/library-builder';
import { MEMBER_TEST_PROVIDERS, registerMemberResolver } from '../testing/member-providers';
import { createTestApp, type TestApp } from '../testing/test-app';
import { createTestDatabase, TEST_DATABASE_URL, type TestDatabase } from '../testing/test-database';
import { MembersController } from './members.controller';
import { MemberFieldsRepository } from '../member-settings/member-fields.repository';

const TIMEZONE = 'Europe/Berlin';
type Who = 'oskar' | 'yuna' | 'dora' | 'ada' | 'nina';

describe.skipIf(!TEST_DATABASE_URL)('Mitglieder-Kern (TEST_DATABASE_URL)', () => {
  let testDb: TestDatabase;
  let t: TestApp;
  const today = todayIn(TIMEZONE);
  const ens = {} as Record<'root' | 'orchestra' | 'windClass' | 'youth', string>;
  const ids = {} as Record<Who | 'adminAccount' | 'plainAccount', string>;
  const m = {} as Record<'orchestra' | 'youth' | 'both' | 'none', string>;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const api = async (who: Who | null, path: string, body?: unknown): Promise<{ status: number; body: any }> => {
    const headers: Record<string, string> = who ? await t.loginAs({ userId: ids[who] }) : {};
    const init: RequestInit = { headers };
    if (body !== undefined) {
      init.method = 'POST';
      headers['content-type'] = 'application/json';
      init.body = JSON.stringify(body);
    }
    const res = await fetch(`${t.baseUrl}/members/${path}`, init);
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : undefined };
  };

  const insertMember = async (name: string, ensembleIds: string[], extra: Partial<typeof members.$inferInsert> = {}) => {
    const id = uuidv7();
    await testDb.db.insert(members).values({
      id,
      memberNumber: `X-${name}`,
      firstName: name,
      lastName: 'Test',
      ...extra,
    });
    for (const ensembleId of ensembleIds)
      await testDb.db.insert(memberEnsembles).values({
        id: uuidv7(),
        memberId: id,
        ensembleId,
        validFrom: '2020-01-01',
      });
    await testDb.db.insert(memberStatusHistory).values({
      id: uuidv7(),
      memberId: id,
      statusKey: 'active',
      validFrom: '2020-01-01',
    });
    return id;
  };

  const auditOf = (memberId: string) => testDb.db.select().from(auditEntries).where(eq(auditEntries.memberId, memberId));

  const person = (firstName: string, lastName: string) => ({
    firstName,
    lastName,
    birthDate: null,
    gender: null,
    email: null,
    phone: null,
    street: null,
    postalCode: null,
    city: null,
    entryDate: null,
  });

  beforeAll(async () => {
    testDb = await createTestDatabase('members');
    const b = new LibraryBuilder(testDb.db);
    ens.root = await b.ensemble('Verein', null);
    ens.orchestra = await b.ensemble('Hauptorchester', ens.root);
    ens.windClass = await b.ensemble('Bläserklasse', ens.orchestra);
    ens.youth = await b.ensemble('Jugendorchester', ens.root);
    await testDb.db.insert(clubSettings).values({ clubName: 'Verein' });
    const reader = await b.role('Lesen', ['member.read']);
    const writer = await b.role('Schreiben', ['member.create', 'member.write']);
    const deleter = await b.role('Löschen', ['member.delete']);
    const nothing = await b.role('Nichts', []);
    ids.oskar = await b.user('Oskar');
    ids.yuna = await b.user('Yuna');
    ids.dora = await b.user('Dora');
    ids.nina = await b.user('Nina');
    ids.ada = await b.user('Ada', { isAdmin: true });
    ids.adminAccount = await b.user('Alleinadmin', { isAdmin: true });
    ids.plainAccount = await b.user('Konto');
    await b.member(ids.oskar, ens.orchestra, writer);
    await b.member(ids.yuna, ens.youth, reader);
    await b.member(ids.dora, ens.orchestra, deleter);
    await b.member(ids.nina, ens.youth, nothing);

    m.orchestra = await insertMember('Orchester', [ens.orchestra]);
    m.youth = await insertMember('Jugend', [ens.youth]);
    m.both = await insertMember('Beide', [ens.orchestra, ens.youth]);
    m.none = await insertMember('Ohne', []);

    t = await createTestApp(
      {
        controllers: [MembersController],
        providers: MEMBER_TEST_PROVIDERS,
      },
      { database: testDb.db, config: { APP_TIMEZONE: TIMEZONE } },
    );
    registerMemberResolver(t);
  });

  afterAll(async () => {
    await t?.close();
    await testDb?.close();
  });

  describe('permissions and visibility (V-56)', () => {
    it('answers per ensemble, without ensemble, with two ensembles, write without delete and admin', async () => {
      const matrix: Array<[Who | null, string, unknown, number]> = [
        [null, `${m.orchestra}/header`, undefined, 401],
        ['oskar', `${m.orchestra}/header`, undefined, 200],
        ['oskar', `${m.youth}/header`, undefined, 404],
        ['oskar', `${m.both}/header`, undefined, 200],
        ['oskar', `${m.none}/header`, undefined, 200],
        ['yuna', `${m.orchestra}/master-data`, undefined, 404],
        ['yuna', `${m.youth}/master-data`, undefined, 200],
        ['yuna', `${m.both}/status-history`, undefined, 200],
        ['yuna', `${m.none}/ensembles`, undefined, 200],
        ['nina', `${m.none}/header`, undefined, 404],
        ['nina', `${uuidv7()}/header`, undefined, 404],
        ['ada', `${m.youth}/header`, undefined, 200],
        ['dora', `${m.orchestra}/header`, undefined, 200],
        ['yuna', `${m.youth}/update-emergency-contacts`, { items: [] }, 403],
        ['yuna', `${m.youth}/exit-preview`, undefined, 403],
        ['oskar', `${m.youth}/update-emergency-contacts`, { items: [] }, 404],
        ['oskar', `${m.both}/update-emergency-contacts`, { items: [] }, 200],
        ['oskar', `${m.orchestra}/delete`, { confirmName: 'Orchester Test' }, 403],
        ['yuna', 'list', undefined, 200],
        ['nina', 'list', undefined, 403],
        ['nina', 'filter-options', undefined, 403],
        ['yuna', 'create-form', undefined, 403],
        ['oskar', 'create-form', undefined, 200],
        ['yuna', 'duplicate-check?firstName=A&lastName=B', undefined, 403],
        [
          'yuna',
          'create',
          {
            ...person('Neu', 'Person'),
            ensembleIds: [],
            statusKey: 'active',
            guardians: [],
          },
          403,
        ],
      ];
      const failures: string[] = [];
      for (const [who, path, body, expected] of matrix) {
        const res = await api(who, path, body);
        if (res.status !== expected) failures.push(`${who} ${path}: ${res.status} (expected ${expected})`);
      }
      expect(failures).toEqual([]);
    });

    it('reports the allowed actions in the header', async () => {
      expect((await api('oskar', `${m.orchestra}/header`)).body).toMatchObject({
        canWrite: true,
        canDelete: false,
        status: { key: 'active', name: 'Aktiv' },
      });
      expect((await api('yuna', `${m.both}/header`)).body).toMatchObject({
        canWrite: false,
        canDelete: false,
      });
      expect((await api('dora', `${m.orchestra}/header`)).body).toMatchObject({ canWrite: true, canDelete: true });
      expect((await api('ada', `${m.youth}/header`)).body.ensembles).toEqual([{ id: ens.youth, name: 'Jugendorchester' }]);
    });

    it('lists only visible members', async () => {
      const names = async (who: Who) => (await api(who, 'list')).body.items.map((r: { name: string }) => r.name).sort();
      expect(await names('oskar')).toEqual(['Beide Test', 'Ohne Test', 'Orchester Test']);
      expect(await names('yuna')).toEqual(['Beide Test', 'Jugend Test', 'Ohne Test']);
    });

    it('offers only own ensembles for new members and rejects foreign ones', async () => {
      expect((await api('oskar', 'create-form')).body.ensembles.map((e: { name: string }) => e.name)).toEqual(['Hauptorchester', 'Bläserklasse']);
      const res = await api('oskar', 'create', {
        ...person('Fremd', 'Person'),
        ensembleIds: [ens.youth],
        statusKey: 'active',
        guardians: [],
      });
      expect(res.status).toBe(403);
    });
  });

  describe('create (V-2, V-3)', () => {
    let first: string;

    it('assigns consecutive member numbers and logs every field', async () => {
      const a = await api('oskar', 'create', {
        ...person('Clara', 'Brandt'),
        city: 'Talheim',
        ensembleIds: [ens.windClass],
        statusKey: 'active',
        guardians: [],
      });
      const b = await api('oskar', 'create', {
        ...person('Tom', 'Brandt'),
        ensembleIds: [],
        statusKey: 'passive',
        guardians: [],
      });
      expect([a.status, b.status]).toEqual([201, 201]);
      first = a.body.id;
      expect((await api('oskar', `${a.body.id}/header`)).body).toMatchObject({
        memberNumber: '0001',
        name: 'Clara Brandt',
        ensembles: [{ name: 'Bläserklasse' }],
      });
      expect((await api('oskar', `${b.body.id}/header`)).body).toMatchObject({
        memberNumber: '0002',
        status: { key: 'passive' },
      });
      const log = (await auditOf(first)).filter((e) => e.kind === 'change');
      expect(log.find((e) => e.field === 'city')).toMatchObject({
        block: 'master-data',
        oldValue: null,
        newValue: 'Talheim',
        userName: 'Oskar',
      });
      expect(log.find((e) => e.field === 'memberNumber')?.newValue).toBe('0001');
    });

    it('never shows the IBAN of a member (BU-20)', async () => {
      await testDb.db.update(members).set({ iban: 'DE89370400440532013000' }).where(eq(members.id, first));
      for (const who of ['oskar', 'ada'] as const) {
        const answers = await Promise.all([`${first}/header`, `${first}/master-data`, 'list?q=Brandt'].map((path) => api(who, path)));
        expect(answers.map((answer) => answer.status), who).toEqual([200, 200, 200]);
        expect(JSON.stringify(answers), who).not.toMatch(/iban|370400440532/i);
        expect((await api(who, 'list?q=DE89370400440532013000')).body.items, who).toEqual([]);
      }
      await testDb.db.update(members).set({ iban: null }).where(eq(members.id, first));
    });

    it('allocates distinct numbers for parallel requests', async () => {
      const results = await Promise.all(
        ['A', 'B', 'C', 'D'].map((n) =>
          api('oskar', 'create', {
            ...person(n, 'Parallel'),
            ensembleIds: [ens.orchestra],
            statusKey: 'active',
            guardians: [],
          }),
        ),
      );
      expect(results.map((r) => r.status)).toEqual([201, 201, 201, 201]);
      const rows = await testDb.db.select({ n: members.memberNumber }).from(members).where(eq(members.lastName, 'Parallel'));
      expect(new Set(rows.map((r) => r.n)).size).toBe(4);
    });

    it('requires a guardian for minors', async () => {
      const minor = {
        ...person('Lia', 'Klein'),
        birthDate: addDays(today, -365 * 10),
        ensembleIds: [],
        statusKey: 'active',
      };
      expect(await api('oskar', 'create', { ...minor, guardians: [] })).toMatchObject({
        status: 400,
        body: { errors: [{ path: '/body/guardians' }] },
      });
      const created = await api('oskar', 'create', {
        ...minor,
        guardians: [
          {
            kind: 'person',
            firstName: 'Katrin',
            lastName: 'Klein',
            phone: '0171',
            email: null,
          },
        ],
      });
      expect(created.status).toBe(201);
      const data = (await api('oskar', `${created.body.id}/master-data`)).body;
      expect(data).toMatchObject({
        isMinor: true,
        guardians: [{ name: 'Katrin Klein', isMember: false, phone: '0171' }],
      });
    });

    it('rejects a birth date in the future or after the entry (V-1, V-3)', async () => {
      const body = { ...person('Uma', 'Ungeboren'), ensembleIds: [], statusKey: 'active', guardians: [] };
      expect(await api('oskar', 'create', { ...body, birthDate: addDays(today, 1) })).toMatchObject({ status: 400, body: { errors: [{ path: '/body/birthDate', code: 'date_in_future' }] } });
      expect(await api('oskar', 'create', { ...body, birthDate: '1990-05-01', entryDate: '1989-01-01' })).toMatchObject({ status: 400, body: { errors: [{ path: '/body/birthDate', code: 'after_entry_date' }] } });
      const update = await api('oskar', `${m.orchestra}/update-master-data`, { ...person('Orchester', 'Test'), birthDate: addDays(today, 1) });
      expect(update).toMatchObject({ status: 400, body: { errors: [{ path: '/body/birthDate', code: 'date_in_future' }] } });
    });

    it('rejects guardians the person cannot see', async () => {
      const res = await api('oskar', 'create', {
        ...person('Max', 'Muster'),
        ensembleIds: [],
        statusKey: 'active',
        guardians: [{ kind: 'member', memberId: m.youth }],
      });
      expect(res).toMatchObject({
        status: 400,
        body: { errors: [{ path: '/body/guardians/0/memberId' }] },
      });
    });

    it('finds possible duplicates among visible members', async () => {
      const res = await api('oskar', 'duplicate-check?firstName=clara&lastName=BRANDT');
      expect(res.body.items).toEqual([expect.objectContaining({ id: first, memberNumber: '0001' })]);
      expect((await api('oskar', 'duplicate-check?firstName=Jugend&lastName=Test')).body.items).toEqual([]);
    });
  });

  describe('master data, guardians and emergency contacts (V-2 bis V-4, V-25)', () => {
    it('logs every read access separately', async () => {
      const before = (await auditOf(m.orchestra)).filter((e) => e.kind === 'read' && e.block === 'master-data').length;
      await api('oskar', `${m.orchestra}/master-data`);
      await api('oskar', `${m.orchestra}/master-data`);
      const after = (await auditOf(m.orchestra)).filter((e) => e.kind === 'read' && e.block === 'master-data');
      expect(after.length).toBe(before + 2);
      expect(after.at(-1)).toMatchObject({ userName: 'Oskar', field: null });
    });

    it('updates master data with old and new value per field', async () => {
      const res = await api('oskar', `${m.orchestra}/update-master-data`, {
        ...person('Orchester', 'Test'),
        city: 'Ulm',
        phone: '07133',
      });
      expect(res).toMatchObject({
        status: 200,
        body: { city: 'Ulm', phone: '07133' },
      });
      const changes = (await auditOf(m.orchestra)).filter((e) => e.kind === 'change').map((e) => [e.field, e.oldValue, e.newValue]);
      expect(changes).toEqual(
        expect.arrayContaining([
          ['city', null, 'Ulm'],
          ['phone', null, '07133'],
        ]),
      );
      expect(changes.some(([field]) => field === 'firstName')).toBe(false);
    });

    it('keeps at least one guardian for minors', async () => {
      const child = await insertMember('Kind', [ens.orchestra], {
        birthDate: addDays(today, -365 * 8),
      });
      await testDb.db.insert(memberRelations).values({
        id: uuidv7(),
        memberId: child,
        firstName: 'Erste',
        lastName: 'Person',
      });
      const [only] = (await api('oskar', `${child}/master-data`)).body.guardians;
      expect(
        await api('oskar', `${child}/remove-guardian`, {
          relationId: only.id,
        }),
      ).toMatchObject({ status: 409, body: { code: 'guardian-required' } });

      const added = await api('oskar', `${child}/add-guardian`, {
        kind: 'member',
        memberId: m.orchestra,
      });
      expect(added.body.guardians.map((g: { name: string; memberId: string | null }) => [g.name, g.memberId])).toEqual([
        ['Erste Person', null],
        ['Orchester Test', m.orchestra],
      ]);
      expect(
        (
          await api('oskar', `${child}/add-guardian`, {
            kind: 'member',
            memberId: m.orchestra,
          })
        ).status,
      ).toBe(409);
      expect((await api('oskar', `${m.orchestra}/master-data`)).body.wards).toEqual([{ id: child, name: 'Kind Test' }]);
      const removed = await api('oskar', `${child}/remove-guardian`, {
        relationId: only.id,
      });
      expect(removed.body.guardians).toHaveLength(1);
      expect((await auditOf(child)).some((e) => e.field === 'guardians' && e.oldValue === 'Erste Person' && e.newValue === null)).toBe(true);

      expect(
        await api('oskar', `${child}/update-master-data`, {
          ...person('Kind', 'Test'),
          birthDate: addDays(today, -365 * 8),
        }),
      ).toMatchObject({ status: 200 });
    });

    it('keeps a different address for a guardian and the mobile number of a member', async () => {
      const added = await api('oskar', `${m.orchestra}/add-guardian`, { kind: 'person', firstName: 'Eva', lastName: 'Getrennt', phone: '0931 5', email: null, street: 'Am Bach 2', postalCode: '97070', city: 'Würzburg' });
      expect(added.body.guardians.find((g: { name: string }) => g.name === 'Eva Getrennt')).toMatchObject({ phone: '0931 5', street: 'Am Bach 2', postalCode: '97070', city: 'Würzburg', isMember: false });
      const data = (await api('oskar', `${m.orchestra}/master-data`)).body;
      const saved = await api('oskar', `${m.orchestra}/update-master-data`, { ...data, mobile: '0170 1234' });
      expect(saved.body.mobile).toBe('0170 1234');
      expect((await auditOf(m.orchestra)).some((e) => e.field === 'mobile' && e.newValue === '0170 1234')).toBe(true);
    });

    it('replaces the emergency contacts', async () => {
      const items = [
        { name: 'Jan Becker', phone: '0151 1', relation: 'Ehepartner' },
        { name: 'Oma', phone: '0151 2', relation: null },
      ];
      expect(
        (
          await api('oskar', `${m.orchestra}/update-emergency-contacts`, {
            items,
          })
        ).body.emergencyContacts,
      ).toEqual(items);
      expect(
        (
          await api('oskar', `${m.orchestra}/update-emergency-contacts`, {
            items: items.slice(1),
          })
        ).body.emergencyContacts,
      ).toEqual(items.slice(1));
    });
  });

  describe('custom fields (V-2)', () => {
    let size = '';
    let large = '';
    let allergies = '';

    beforeAll(async () => {
      const repo = t.app.get(MemberFieldsRepository);
      const [s, a] = await repo.create([
        { name: 'Kleidergröße', type: 'select', required: false, purpose: 'Bestellung der Vereinskleidung', options: ['M', 'L'] },
        { name: 'Allergien', type: 'text', required: true, purpose: 'Verpflegung auf Ausflügen', options: [] },
      ]);
      size = s.id;
      large = s.options[1].id;
      allergies = a.id;
    });

    afterAll(async () => {
      await t.app.get(MemberFieldsRepository).delete(allergies);
      await t.app.get(MemberFieldsRepository).delete(size);
    });

    it('offers the fields in the create form and checks the values', async () => {
      expect((await api('oskar', 'create-form')).body.customFields.map((f: { name: string; purpose: string }) => [f.name, f.purpose])).toEqual([
        ['Kleidergröße', 'Bestellung der Vereinskleidung'],
        ['Allergien', 'Verpflegung auf Ausflügen'],
      ]);
      const base = { ...person('Fiona', 'Feld'), ensembleIds: [], statusKey: 'active', guardians: [] };
      const missing = await api('oskar', 'create', { ...base, customFields: { [size]: large } });
      expect(missing.body.errors).toEqual([{ path: `/body/customFields/${allergies}`, code: 'required' }]);
      const wrong = await api('oskar', 'create', { ...base, customFields: { [size]: allergies, [allergies]: 'keine' } });
      expect(wrong.body.errors).toEqual([{ path: `/body/customFields/${size}`, code: 'invalid_option' }]);
      const created = await api('oskar', 'create', { ...base, customFields: { [size]: large, [allergies]: 'Nüsse' } });
      expect(created.status).toBe(201);
      const data = (await api('oskar', `${created.body.id}/master-data`)).body;
      expect(data.customFields).toEqual({ [size]: large, [allergies]: 'Nüsse' });
      expect(data.customFieldDefinitions.map((f: { id: string }) => f.id)).toEqual([size, allergies]);
      const log = (await auditOf(created.body.id)).filter((e) => e.kind === 'change' && e.field?.startsWith('custom.')).map((e) => [e.field, e.newValue]);
      expect(log).toEqual(expect.arrayContaining([['custom.Kleidergröße', 'L'], ['custom.Allergien', 'Nüsse']]));

      const updated = await api('oskar', `${created.body.id}/update-master-data`, { ...person('Fiona', 'Feld'), customFields: { [size]: null, [allergies]: 'keine' } });
      expect(updated.body.customFields).toEqual({ [allergies]: 'keine' });
      const changes = (await auditOf(created.body.id)).filter((e) => e.field?.startsWith('custom.')).map((e) => [e.field, e.oldValue, e.newValue]);
      expect(changes).toEqual(expect.arrayContaining([['custom.Kleidergröße', 'L', null], ['custom.Allergien', 'Nüsse', 'keine']]));
      const untouched = await api('oskar', `${created.body.id}/update-master-data`, { ...person('Fiona', 'Feld'), city: 'Ulm' });
      expect(untouched.body.customFields).toEqual({ [allergies]: 'keine' });
    });
  });

  describe('ensembles (V-56)', () => {
    it('changes only own ensembles and keeps foreign ones', async () => {
      const res = await api('oskar', `${m.both}/change-ensembles`, {
        date: today,
        add: [ens.windClass],
        remove: [ens.orchestra],
      });
      expect(res.status).toBe(200);
      expect(res.body.items.map((i: { ensemble: { name: string }; own: boolean }) => [i.ensemble.name, i.own]).sort()).toEqual([
        ['Bläserklasse', true],
        ['Jugendorchester', false],
      ]);
      const rows = await testDb.db
        .select()
        .from(memberEnsembles)
        .where(and(eq(memberEnsembles.memberId, m.both), eq(memberEnsembles.ensembleId, ens.orchestra)));
      expect(rows[0].validTo).toBe(addDays(today, -1));
      expect(
        (
          await api('oskar', `${m.both}/change-ensembles`, {
            date: today,
            add: [],
            remove: [ens.youth],
          })
        ).status,
      ).toBe(403);
      expect(
        (
          await api('oskar', `${m.both}/change-ensembles`, {
            date: today,
            add: [ens.youth],
            remove: [],
          })
        ).status,
      ).toBe(403);
      expect((await auditOf(m.both)).some((e) => e.block === 'ensembles' && e.field === 'ensembles.Bläserklasse')).toBe(true);
    });
  });

  describe('status and exit (V-5, V-6, V-8)', () => {
    it('changes the status from a date and keeps the history', async () => {
      const future = addDays(today, 10);
      const res = await api('oskar', `${m.none}/change-status`, {
        statusKey: 'passive',
        validFrom: future,
      });
      expect(res.body.items.map((i: { status: { key: string }; validFrom: string; validTo: string | null }) => [i.status.key, i.validFrom, i.validTo])).toEqual([
        ['passive', future, null],
        ['active', '2020-01-01', addDays(future, -1)],
      ]);
      expect((await api('oskar', `${m.none}/header`)).body.status.key).toBe('active');
      expect(
        (
          await api('oskar', `${m.none}/change-status`, {
            statusKey: 'active',
            validFrom: future,
          })
        ).status,
      ).toBe(400);
      expect(
        (
          await api('oskar', `${m.none}/change-status`, {
            statusKey: 'exited',
            validFrom: addDays(future, 1),
          })
        ).status,
      ).toBe(400);
    });

    it('proposes the earliest exit date after the notice period', async () => {
      const preview = await api('oskar', `${m.orchestra}/exit-preview?noticeDate=2026-11-19`);
      expect(preview.body).toMatchObject({
        noticeDate: '2026-11-19',
        earliestExitDate: '2026-12-31',
        notice: { amount: 6, unit: 'weeks', until: 'quarter-end' },
        alreadyExited: false,
      });
      expect(preview.body.reasons).toContainEqual({
        key: 'relocation',
        name: 'Umzug',
        requiresNotice: true,
      });
    });

    it('rejects a notice in the future or after the exit', async () => {
      const body = { exitDate: addDays(today, 400), reasonKey: 'relocation', deviationReason: null, lockAccount: false };
      expect(await api('oskar', `${m.orchestra}/exit`, { ...body, noticeDate: addDays(today, 1) })).toMatchObject({ status: 400, body: { errors: [{ path: '/body/noticeDate', code: 'date_in_future' }] } });
      expect(await api('oskar', `${m.orchestra}/exit`, { ...body, noticeDate: today, exitDate: addDays(today, -1) })).toMatchObject({ status: 400, body: { errors: [{ path: '/body/noticeDate', code: 'after_exit_date' }] } });
    });

    it('needs a reason to shorten the notice period, logs it and locks the account', async () => {
      await testDb.db.update(members).set({ accountUserId: ids.plainAccount }).where(eq(members.id, m.orchestra));
      const exitDate = today;
      const body = {
        noticeDate: today,
        exitDate,
        reasonKey: 'relocation',
        deviationReason: null,
        lockAccount: true,
      };
      expect(
        exitDate <
          earliestExitDate(today, {
            amount: 6,
            unit: 'weeks',
            until: 'quarter-end',
          }),
      ).toBe(true);
      expect(await api('oskar', `${m.orchestra}/exit`, body)).toMatchObject({
        status: 409,
        body: { code: 'notice-period-violated' },
      });

      const res = await api('oskar', `${m.orchestra}/exit`, {
        ...body,
        deviationReason: 'Umzug ins Ausland',
      });
      expect(res.status).toBe(200);
      expect(res.body.items[0]).toMatchObject({
        status: { key: 'exited' },
        validFrom: addDays(exitDate, 1),
        exitReason: { name: 'Umzug' },
        deviationReason: 'Umzug ins Ausland',
      });
      const [account] = await testDb.db.select().from(users).where(eq(users.id, ids.plainAccount));
      expect(account.status).toBe('blocked');
      const log = (await auditOf(m.orchestra)).filter((e) => e.block === 'exit' && e.kind === 'change');
      expect(log.map((e) => [e.field, e.newValue])).toEqual(
        expect.arrayContaining([
          ['exit.deviationReason', 'Umzug ins Ausland'],
          ['exit.accountLocked', 'true'],
        ]),
      );

      expect((await api('oskar', `${m.orchestra}/header`)).body).toMatchObject({
        exit: {
          date: exitDate,
          reason: { key: 'relocation' },
          planned: true,
        },
      });
      expect(
        await api('oskar', `${m.orchestra}/exit`, {
          ...body,
          deviationReason: 'x',
        }),
      ).toMatchObject({ status: 409, body: { code: 'already-exited' } });
    });

    it('hides exited members by default but keeps them visible', async () => {
      await testDb.db
        .update(memberStatusHistory)
        .set({ validFrom: today })
        .where(and(eq(memberStatusHistory.memberId, m.orchestra), eq(memberStatusHistory.statusKey, 'exited')));
      const names = async (query: string) => (await api('oskar', `list${query}`)).body.items.map((r: { name: string }) => r.name);
      expect(await names('')).not.toContain('Orchester Test');
      expect(await names('?showExited=true')).toContain('Orchester Test');
      expect(await names('?status=exited')).toEqual(['Orchester Test']);
      expect((await api('oskar', `${m.orchestra}/header`)).status).toBe(200);
    });

    it('shows the current status of every member in the list (V-1, V-5)', async () => {
      const created = await api('oskar', 'create', { ...person('Paula', 'Passiv'), ensembleIds: [ens.orchestra], statusKey: 'passive', guardians: [] });
      expect(created.status).toBe(201);
      const statusOf = async (query: string) =>
        Object.fromEntries(((await api('oskar', `list${query}`)).body.items as Array<{ name: string; status: { key: string } | null }>).map((r) => [r.name, r.status?.key ?? null]));
      expect(await statusOf('')).toMatchObject({ 'Paula Passiv': 'passive', 'Beide Test': 'active' });
      const passive = await statusOf('?status=passive');
      expect(passive).toMatchObject({ 'Paula Passiv': 'passive' });
      expect(new Set(Object.values(passive))).toEqual(new Set(['passive']));
      expect(await statusOf('?status=exited')).toEqual({ 'Orchester Test': 'exited' });
    });

    it('asks for a notice only when the reason needs one (V-46)', async () => {
      const member = await insertMember('Kündigung', [ens.orchestra]);
      const body = { noticeDate: null, exitDate: today, deviationReason: null, lockAccount: false };
      expect((await api('oskar', `${member}/exit-preview`)).body.reasons).toEqual(
        expect.arrayContaining([expect.objectContaining({ key: 'deceased', requiresNotice: false }), expect.objectContaining({ key: 'relocation', requiresNotice: true })]),
      );
      expect(await api('oskar', `${member}/exit`, { ...body, reasonKey: 'relocation' })).toMatchObject({ status: 400, body: { errors: [{ path: '/body/noticeDate', code: 'required' }] } });
      const res = await api('oskar', `${member}/exit`, { ...body, reasonKey: 'deceased' });
      expect(res.status).toBe(200);
      expect(res.body.items[0]).toMatchObject({ exitReason: { key: 'deceased' }, noticeDate: null, deviationReason: null });
    });

    it('does not lock the last administrator', async () => {
      await testDb.db.update(users).set({ status: 'blocked' }).where(eq(users.id, ids.ada));
      const member = await insertMember('Admin', [ens.orchestra], {
        accountUserId: ids.adminAccount,
      });
      const res = await api('oskar', `${member}/exit`, {
        noticeDate: '2026-01-01',
        exitDate: '2026-12-31',
        reasonKey: 'time',
        deviationReason: null,
        lockAccount: true,
      });
      await testDb.db.update(users).set({ status: 'active' }).where(eq(users.id, ids.ada));
      expect(res).toMatchObject({
        status: 409,
        body: { code: 'last-admin' },
      });
    });
  });

  describe('delete (V-56, V-25)', () => {
    it('needs member.delete and the exact name, keeps the log and converts guardian links', async () => {
      const parent = await insertMember('Elternteil', [ens.orchestra], {
        phone: '0711',
      });
      const child = await insertMember('Kleines', [ens.orchestra], {
        birthDate: addDays(today, -365 * 5),
      });
      await testDb.db.insert(memberRelations).values({ id: uuidv7(), memberId: child, guardianMemberId: parent });

      expect(
        await api('dora', `${parent}/delete`, {
          confirmName: 'Jemand Anderes',
        }),
      ).toMatchObject({
        status: 400,
        body: { errors: [{ path: '/body/confirmName' }] },
      });
      expect(
        (
          await api('dora', `${parent}/delete`, {
            confirmName: ' elternteil  test ',
          })
        ).status,
      ).toBe(204);
      expect((await api('dora', `${parent}/header`)).status).toBe(404);
      expect((await auditOf(parent)).some((e) => e.kind === 'change' && e.field === 'member' && e.oldValue === 'Elternteil Test')).toBe(true);
      expect((await api('dora', `${child}/master-data`)).body.guardians).toEqual([
        expect.objectContaining({
          name: 'Elternteil Test',
          isMember: false,
          phone: '0711',
          memberId: null,
        }),
      ]);
    });
  });
});
