import { and, eq, inArray } from 'drizzle-orm';
import { MEMBER_FIELD_LIMITS } from '@vm-web/shared';
import { AccessContext } from '../access/access-context';
import { AccessRepository } from '../access/access.repository';
import { uuidv7 } from '../common/ids/uuid-v7';
import { todayIn } from '../common/time/today';
import { auditEntries, clubSettings, memberEnsembles, memberFieldDefinitions, memberFieldValues, members, memberStatusHistory } from '../db/schema';
import { MembersController } from '../members/members.controller';
import { MembersService } from '../members/members.service';
import { AuditRecorder } from '../members-core/audit/audit-recorder';
import { DataExportService } from '../privacy/data-export.service';
import { LibraryBuilder } from '../testing/library-builder';
import { privacyTestProviders, registerMemberResolver } from '../testing/member-providers';
import { createTestApp, type TestApp } from '../testing/test-app';
import { createTestDatabase, TEST_DATABASE_URL, type TestDatabase } from '../testing/test-database';
import { MemberFieldValuesController } from './member-field-values.controller';
import { MemberFieldsSettingsController } from './member-fields-settings.controller';
import { MemberFieldsService } from './member-fields.service';

const TIMEZONE = 'Europe/Berlin';
type Who = 'set' | 'oskar' | 'yuna' | 'wanda';

describe.skipIf(!TEST_DATABASE_URL)('Eigene Felder für Mitglieder (TEST_DATABASE_URL)', () => {
  let testDb: TestDatabase;
  let t: TestApp;
  const today = todayIn(TIMEZONE);
  const ens = {} as Record<'root' | 'orchestra' | 'youth', string>;
  const ids = {} as Record<Who, string>;
  let anna = '';
  let instrument = '';
  let shirt = '';
  let sizes: { id: string; label: string }[] = [];

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const api = async (who: Who, path: string, body?: unknown): Promise<{ status: number; body: any }> => {
    const headers: Record<string, string> = await t.loginAs({ userId: ids[who] });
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

  const person = (firstName: string, customFields: Record<string, unknown>) => ({
    firstName,
    lastName: 'Feld',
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
    customFields,
  });

  beforeAll(async () => {
    testDb = await createTestDatabase('member_fields');
    const b = new LibraryBuilder(testDb.db);
    ens.root = await b.ensemble('Verein', null);
    ens.orchestra = await b.ensemble('Hauptorchester', ens.root);
    ens.youth = await b.ensemble('Jugendorchester', ens.root);
    await testDb.db.insert(clubSettings).values({ clubName: 'Verein' });
    ids.set = await b.user('Setzer');
    ids.oskar = await b.user('Oskar');
    ids.yuna = await b.user('Yuna');
    ids.wanda = await b.user('Wanda');
    await b.member(ids.set, ens.youth, await b.role('Einstellungen', ['member.settings']));
    await b.member(ids.oskar, ens.orchestra, await b.role('Schreiben', ['member.write']));
    await b.member(ids.yuna, ens.orchestra, await b.role('Lesen', ['member.read']));
    await b.member(ids.wanda, ens.youth, await b.role('Schreiben Jugend', ['member.write']));
    anna = uuidv7();
    await testDb.db.insert(members).values({ id: anna, memberNumber: 'F-1', firstName: 'Anna', lastName: 'Feld' });
    await testDb.db.insert(memberEnsembles).values({ id: uuidv7(), memberId: anna, ensembleId: ens.orchestra, validFrom: '2000-01-01' });
    await testDb.db.insert(memberStatusHistory).values({ id: uuidv7(), memberId: anna, statusKey: 'active', validFrom: '2000-01-01' });

    t = await createTestApp(
      { controllers: [MembersController, MemberFieldsSettingsController, MemberFieldValuesController], providers: privacyTestProviders(async () => new Response(null, { status: 204 })) },
      { database: testDb.db, config: { APP_TIMEZONE: TIMEZONE } },
    );
    registerMemberResolver(t);
  });

  afterAll(async () => {
    await t?.close();
    await testDb?.close();
  });

  it('lets only member.settings define fields, each with a purpose (V-2)', async () => {
    const field = { id: null, name: 'Instrument', type: 'text', required: true, purpose: 'Besetzung der Register planen', options: [] };
    expect((await api('oskar', 'member-settings/fields/save', field)).status).toBe(403);
    expect((await api('set', 'member-settings/fields/save', { ...field, purpose: '' })).status).toBe(400);
    const saved = await api('set', 'member-settings/fields/save', field);
    instrument = saved.body.items[0].id;
    expect((await api('set', 'member-settings/fields/save', { ...field, name: 'instrument' })).body.code).toBe('name-taken');
    expect((await api('set', 'member-settings/fields/save', { id: null, name: 'T-Shirt', type: 'select', required: false, purpose: 'Vereinskleidung bestellen', options: [] })).status).toBe(400);
    const withShirt = await api('set', 'member-settings/fields/save', { id: null, name: 'T-Shirt', type: 'select', required: false, purpose: 'Vereinskleidung bestellen', options: [{ label: 'M' }, { label: 'L' }] });
    shirt = withShirt.body.items[1].id;
    sizes = withShirt.body.items[1].options;
    expect((await api('set', 'member-settings/fields/reorder', { fieldIds: [shirt, instrument] })).body.items.map((f: { name: string }) => f.name)).toEqual(['T-Shirt', 'Instrument']);
    expect((await api('yuna', 'member-settings/fields')).body.items).toHaveLength(2);
    expect((await api('set', 'member-settings/fields/save', { id: shirt, name: 'T-Shirt', type: 'text', required: false, purpose: 'x', options: [] })).body).toMatchObject({ errors: [{ path: '/body/type' }] });
  });

  it('reads and saves the values at the member with checks and log (V-2, V-25)', async () => {
    expect((await api('yuna', `members/${anna}/custom-fields`)).body).toMatchObject({ values: {}, canWrite: false });
    expect((await api('yuna', `members/${anna}/save-custom-fields`, { values: {} })).status).toBe(403);
    expect((await api('wanda', `members/${anna}/custom-fields`)).status).toBe(404);
    expect((await api('oskar', `members/${anna}/save-custom-fields`, { values: { [shirt]: sizes[0].id } })).body).toMatchObject({ errors: [{ path: `/body/values/${instrument}`, code: 'required' }] });
    expect((await api('oskar', `members/${anna}/save-custom-fields`, { values: { [instrument]: 'Tuba', [shirt]: uuidv7() } })).body).toMatchObject({ errors: [{ code: 'invalid_option' }] });
    await testDb.db.delete(auditEntries);
    const saved = await api('oskar', `members/${anna}/save-custom-fields`, { values: { [instrument]: 'Tuba', [shirt]: sizes[1].id } });
    expect(saved.body).toMatchObject({ values: { [instrument]: 'Tuba', [shirt]: sizes[1].id }, canWrite: true });
    const log = await testDb.db.select().from(auditEntries).where(and(eq(auditEntries.memberId, anna), eq(auditEntries.block, 'custom-fields')));
    expect(log.map((e) => [e.field, e.newValue]).sort()).toEqual([
      ['field.Instrument', 'Tuba'],
      ['field.T-Shirt', 'L'],
    ]);
  });

  it('rejects unknown options and writes without member.settings (V-2)', async () => {
    expect((await api('set', 'member-settings/fields/save', { id: shirt, name: 'T-Shirt', type: 'select', required: false, purpose: 'x', options: [...sizes, { id: uuidv7(), label: 'XL' }] })).body).toMatchObject({ errors: [{ path: '/body/options', code: 'unknown_option' }] });
    expect((await api('oskar', `member-settings/fields/${shirt}/delete`, {})).status).toBe(403);
    expect((await api('oskar', 'member-settings/fields/reorder', { fieldIds: [instrument, shirt] })).status).toBe(403);
  });

  it('removes values of deleted options and fields and logs it per member (V-2, V-52)', async () => {
    await testDb.db.delete(auditEntries);
    await api('set', 'member-settings/fields/save', { id: shirt, name: 'T-Shirt', type: 'select', required: false, purpose: 'Vereinskleidung bestellen', options: [sizes[0]] });
    expect((await api('oskar', `members/${anna}/custom-fields`)).body.values).toEqual({ [instrument]: 'Tuba' });
    const log = await testDb.db.select().from(auditEntries).where(and(eq(auditEntries.memberId, anna), eq(auditEntries.field, 'field.T-Shirt')));
    expect(log.map((e) => [e.oldValue, e.newValue])).toEqual([['L', null]]);
  });

  it('stops at the field limit (V-2)', async () => {
    const extra = Array.from({ length: MEMBER_FIELD_LIMITS.fields - 2 }, (_, i) => ({ id: uuidv7(), name: `Extra ${i}`, type: 'text', required: false, purpose: 'x', position: 10 + i }));
    await testDb.db.insert(memberFieldDefinitions).values(extra);
    expect((await api('set', 'member-settings/fields/save', { id: null, name: 'Zu viel', type: 'text', required: false, purpose: 'x', options: [] })).body).toMatchObject({ errors: [{ path: '/body', code: 'too_big' }] });
    await testDb.db.delete(memberFieldDefinitions).where(inArray(memberFieldDefinitions.id, extra.map((f) => f.id)));
  });

  it('needs required fields when creating a member (V-2)', async () => {
    expect((await api('oskar', 'members/create', person('Ohne', {}))).body).toMatchObject({ errors: [{ path: `/body/customFields/${instrument}`, code: 'required' }] });
    const created = await api('oskar', 'members/create', person('Mit', { [instrument]: 'Horn' }));
    expect(created.status).toBe(201);
    const [value] = await testDb.db.select().from(memberFieldValues).where(eq(memberFieldValues.memberId, created.body.id));
    expect(value).toMatchObject({ fieldId: instrument, value: 'Horn' });
  });

  it('lets applications and imports skip required fields (V-2)', async () => {
    const accessRepo = t.app.get(AccessRepository);
    const access = new AccessContext(await accessRepo.loadAccessInput((await accessRepo.loadUser(ids.oskar))!));
    const service = t.app.get(MembersService);
    const create = (firstName: string, values: Record<string, unknown>, customFieldsOptional?: boolean) =>
      t.app.get(AuditRecorder).run([], () => service.create(access, ids.oskar, person(firstName, values), { customFieldsOptional }));
    await expect(create('Strikt', {})).rejects.toMatchObject({ errors: [{ code: 'required' }] });
    const created = await create('Antrag', {}, true);
    expect(await testDb.db.select().from(memberFieldValues).where(eq(memberFieldValues.memberId, created.id))).toEqual([]);
    await expect(create('Falsch', { [instrument]: 3 }, true)).rejects.toMatchObject({ errors: [{ code: 'invalid_type' }] });
  });

  it('lists the fields with purpose in the privacy text and the data export (V-24, V-26)', async () => {
    const appendix = await t.app.get(MemberFieldsService).privacyAppendix();
    expect(appendix).toContain('## Weitere Angaben zu Mitgliedern');
    expect(appendix).toContain('- **Instrument** (Pflichtangabe): Besetzung der Register planen');
    expect(appendix).toMatch(/- \*\*T\\?-Shirt\*\* \(freiwillig\): Vereinskleidung bestellen/);
    const data = await t.app.get(DataExportService).data(anna, { criminalRecord: false });
    expect(data.customFields).toEqual([{ name: 'Instrument', value: 'Tuba', purpose: 'Besetzung der Register planen' }]);
    await api('set', `member-settings/fields/${instrument}/delete`, {});
    expect(await testDb.db.select().from(memberFieldValues).where(eq(memberFieldValues.fieldId, instrument))).toEqual([]);
  });
});
