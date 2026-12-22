import { APP_INTERCEPTOR } from '@nestjs/core';
import { asc, sql } from 'drizzle-orm';
import { RULE_SINCE_ALWAYS, type RuleItem } from '@vm-web/shared';
import { uuidv7 } from '../common/ids/uuid-v7';
import { todayIn } from '../common/time/today';
import { auditEntries } from '../db/schema';
import { AuditRecorder } from '../members-core/audit/audit-recorder';
import { AuditInterceptor } from '../members-core/audit/audit.interceptor';
import { AuditRepository } from '../members-core/audit/audit.repository';
import { MemberScopeService } from '../members-core/member-scope.service';
import { LibraryBuilder } from '../testing/library-builder';
import { ConsentRepository } from '../members-core/consents/consent.repository';
import { ActiveMembersRepository } from './active-members.repository';
import { ConsentTypesService } from './consent-types.service';
import { RetentionRepository } from './retention.repository';
import { RetentionService } from './retention.service';
import { JoinSettingsRepository } from './join-settings.repository';
import { JoinSettingsService } from './join-settings.service';
import { MAIL_TRANSPORT, MailService } from '../mail/mail.service';
import { createTestApp, type TestApp } from '../testing/test-app';
import { createTestDatabase, TEST_DATABASE_URL, type TestDatabase } from '../testing/test-database';
import { MemberSettingsController } from './member-settings.controller';
import { HonorFactsRepository } from '../members-core/honor-facts.repository';
import { CheckSettingsRepository } from './check-settings.repository';
import { HonorRulesService } from './honor-rules.service';
import { QualificationTypesRepository } from './qualification-types.repository';
import { QualificationTypesService } from './qualification-types.service';
import { CheckSettingsService } from './check-settings.service';
import { MemberNumberRepository } from './member-number.repository';
import { MemberNumberService } from './member-number.service';
import { RulesRepository } from './rules.repository';
import { RulesService } from './rules.service';
import { StatuteService } from './statute.service';
import { MemberFieldsRepository } from './member-fields.repository';
import { MemberFieldsService } from './member-fields.service';

const TIMEZONE = 'Europe/Berlin';

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

describe.skipIf(!TEST_DATABASE_URL)('Satzung & Regeln (TEST_DATABASE_URL)', () => {
  let testDb: TestDatabase;
  let t: TestApp;
  const ids = {} as Record<string, string>;
  const today = todayIn(TIMEZONE);
  const nextYear = addDays(today, 40);

  beforeAll(async () => {
    testDb = await createTestDatabase('member_settings');
    const b = new LibraryBuilder(testDb.db);
    ids.root = await b.ensemble('Verein', null);
    ids.orchestra = await b.ensemble('Hauptorchester', ids.root);
    const secretary = await b.role('Schriftführung', ['member.settings']);
    const viewer = await b.role('Satzung lesen', ['member.settings-read']);
    const writer = await b.role('Mitgliederpflege', ['member.delete']);
    ids.eva = await b.user('Eva');
    ids.mo = await b.user('Mo');
    ids.lena = await b.user('Lena');
    ids.ada = await b.user('Ada', { isAdmin: true });
    await b.member(ids.eva, ids.orchestra, secretary);
    await b.member(ids.mo, ids.root, writer);
    await b.member(ids.lena, ids.orchestra, viewer);

    t = await createTestApp(
      {
        controllers: [MemberSettingsController],
        providers: [RulesService, RulesRepository, StatuteService, MemberNumberService, MemberNumberRepository, CheckSettingsService, CheckSettingsRepository, QualificationTypesService, QualificationTypesRepository, HonorRulesService, ConsentTypesService, ConsentRepository, ActiveMembersRepository, RetentionService, RetentionRepository, JoinSettingsService, JoinSettingsRepository, MemberFieldsService, MemberFieldsRepository, MailService, { provide: MAIL_TRANSPORT, useValue: null }, HonorFactsRepository, MemberScopeService, AuditRecorder, AuditRepository, { provide: APP_INTERCEPTOR, useClass: AuditInterceptor }],
      },
      { database: testDb.db, config: { APP_TIMEZONE: TIMEZONE } },
    );
  });

  afterAll(async () => {
    await t?.close();
    await testDb?.close();
  });

  type Who = 'eva' | 'mo' | 'ada' | 'lena';
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const api = async (who: Who | null, path: string, body?: unknown): Promise<{ status: number; body: any }> => {
    const headers: Record<string, string> = who ? await t.loginAs({ userId: ids[who] }) : {};
    const init: RequestInit = { headers };
    if (body !== undefined) {
      init.method = 'POST';
      headers['content-type'] = 'application/json';
      init.body = JSON.stringify(body);
    }
    const res = await fetch(`${t.baseUrl}/member-settings/${path}`, init);
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : undefined };
  };
  const rules = async (): Promise<RuleItem[]> => (await api('eva', 'rules')).body.items;
  const rule = async (kind: string, key: string) => (await rules()).find((r) => r.kind === kind && r.key === key);
  const save = (body: Record<string, unknown>) => api('eva', 'rules/save', { key: null, versionId: null, validTo: null, mode: 'from', ...body });

  describe('permissions (V-46)', () => {
    it('needs member.settings-read for reading and member.settings for changing', async () => {
      const someId = uuidv7();
      const matrix: Array<[Who | null, string, unknown, number]> = [
        [null, 'rules', undefined, 401],
        ['mo', 'rules', undefined, 403],
        ['mo', 'rules/save', { kind: 'voting', key: null, mode: 'from', versionId: null, validFrom: nextYear, validTo: null, data: { minAge: 16 } }, 403],
        ['mo', `rules/${someId}/delete`, {}, 403],
        ['eva', 'rules', undefined, 200],
        ['ada', 'rules', undefined, 200],
        ['lena', 'rules', undefined, 200],
        ['lena', 'member-number', undefined, 200],
        ['lena', 'checks', undefined, 200],
        ['lena', 'save-member-number', { prefix: '', digits: 4, nextNumber: 1 }, 403],
        ['lena', 'save-checks', { yearEndCheckFrom: '09-01' }, 403],
        ['lena', `rules/${someId}/delete`, {}, 403],
        ['eva', `rules/${someId}/delete`, {}, 404],
        ['mo', 'member-number', undefined, 403],
        ['mo', 'save-member-number', { prefix: '', digits: 4, nextNumber: 1 }, 403],
        ['eva', 'member-number', undefined, 200],
        ['mo', 'checks', undefined, 403],
        ['mo', 'save-checks', { yearEndCheckFrom: '09-01' }, 403],
      ];
      const failures: string[] = [];
      for (const [who, path, body, expected] of matrix) {
        const res = await api(who, path, body);
        if (res.status !== expected) failures.push(`${who} ${path}: ${res.status} (expected ${expected})`);
      }
      expect(failures).toEqual([]);
    });
  });

  describe('rules with periods (V-46, V-5, V-6, V-7, V-10, V-49)', () => {
    it('starts with the default rules valid always', async () => {
      const items = await rules();
      expect(items.map((r) => `${r.kind}/${r.key}`)).toEqual(expect.arrayContaining(['model/active', 'status/exited', 'voting/voting', 'honor-rule/bronze']));
      expect(items.every((r) => r.versions.length === 1 && r.versions[0].validFrom === RULE_SINCE_ALWAYS && r.versions[0].validTo === null && r.versions[0].state === 'current')).toBe(true);
    });

    it('ends the previous version of a single rule on the day before a new one', async () => {
      const res = await save({ kind: 'voting', validFrom: nextYear, data: { minAge: 18 } });
      expect(res.status).toBe(200);
      const voting = await rule('voting', 'voting');
      expect(voting?.versions.map((v) => [v.validFrom, v.validTo, v.state, v.data])).toEqual([
        [RULE_SINCE_ALWAYS, addDays(nextYear, -1), 'current', { minAge: 16 }],
        [nextYear, null, 'planned', { minAge: 18 }],
      ]);
      const statute = t.app.get(StatuteService);
      expect((await statute.at(today)).voting.minAge).toBe(16);
      expect((await statute.at(nextYear)).voting.minAge).toBe(18);
      expect((await statute.at('1999-01-01')).voting.minAge).toBe(16);
    });

    it('keeps memberships of a model and changes only its fee from a date', async () => {
      const active = await rule('model', 'active');
      const data = { ...active?.versions[0].data, annualFeeCents: 7200 };
      expect((await save({ kind: 'model', key: 'active', validFrom: nextYear, data })).status).toBe(200);
      const statute = t.app.get(StatuteService);
      expect((await statute.at(today)).models.find((m) => m.key === 'active')?.annualFeeCents).toBeNull();
      expect((await statute.at(nextYear)).models.find((m) => m.key === 'active')?.annualFeeCents).toBe(7200);
    });

    it('rejects a new version that does not start after the latest one', async () => {
      expect(await save({ kind: 'voting', validFrom: today, data: { minAge: 15 } })).toMatchObject({ status: 409, body: { code: 'rule-version-order' } });
    });

    it('corrects a version in place and logs the change', async () => {
      const voting = await rule('voting', 'voting');
      const current = voting?.versions[0];
      const res = await save({ kind: 'voting', mode: 'correct', versionId: current?.id, validFrom: current?.validFrom, validTo: current?.validTo, data: { minAge: 12 } });
      expect(res.status).toBe(200);
      expect((await t.app.get(StatuteService).at(today)).voting.minAge).toBe(12);
      const log = await testDb.db.select().from(auditEntries).orderBy(asc(auditEntries.at));
      const entry = log.find((e) => e.field === 'voting.voting.minAge' && e.oldValue === '16' && e.newValue === '12');
      expect(entry).toMatchObject({ kind: 'change', block: 'statute', userName: 'Eva', memberId: null });
    });

    it('rejects versions that overlap', async () => {
      const voting = await rule('voting', 'voting');
      const current = voting?.versions[0];
      expect(await save({ kind: 'voting', mode: 'correct', versionId: current?.id, validFrom: RULE_SINCE_ALWAYS, validTo: null, data: { minAge: 12 } })).toMatchObject({
        status: 409,
        body: { code: 'rule-overlap' },
      });
    });

    it('adds a new model with a key from its name', async () => {
      const data = { name: 'Fördernde', annualFeeCents: 3000, feeIsMinimum: true, dueOn: '01-01', group: null, untilAge: null, successorKey: null };
      expect((await save({ kind: 'model', validFrom: today, data })).status).toBe(200);
      expect((await rule('model', 'foerdernde'))?.versions[0]).toMatchObject({ validFrom: today, validTo: null, state: 'current' });
    });

    it('ends a model that still applies', async () => {
      const model = await rule('model', 'foerdernde');
      const version = model?.versions[0];
      expect((await save({ kind: 'model', key: 'foerdernde', mode: 'correct', versionId: version?.id, validFrom: today, validTo: today, data: version?.data })).status).toBe(200);
      expect((await t.app.get(StatuteService).at(addDays(today, 1))).models.some((m) => m.key === 'foerdernde')).toBe(false);
    });

    it('refuses a second rule with the same name at the same time', async () => {
      expect(await save({ kind: 'status', validFrom: today, data: { name: ' aktiv ', countsAsActive: true, canVote: true } })).toMatchObject({ status: 409, body: { code: 'name-taken' } });
      expect(await save({ kind: 'exit-reason', validFrom: today, data: { name: 'Umzug' } })).toMatchObject({ status: 409, body: { code: 'name-taken' } });
    });

    it('refuses rules that would be incomplete on a day', async () => {
      const exited = await rule('status', 'exited');
      const version = exited?.versions[0];
      expect(await save({ kind: 'status', key: 'exited', mode: 'correct', versionId: version?.id, validFrom: RULE_SINCE_ALWAYS, validTo: today, data: version?.data })).toMatchObject({
        status: 409,
        body: { code: 'rules-invalid' },
      });
    });

    it('deletes only planned versions and reopens the one before', async () => {
      const voting = await rule('voting', 'voting');
      const [current, planned] = voting?.versions ?? [];
      expect(await api('eva', `rules/${current.id}/delete`, {})).toMatchObject({ status: 409, body: { code: 'version-not-planned' } });
      expect((await api('eva', `rules/${planned.id}/delete`, {})).status).toBe(200);
      expect((await rule('voting', 'voting'))?.versions.map((v) => [v.validFrom, v.validTo])).toEqual([[RULE_SINCE_ALWAYS, null]]);
    });

    it('keeps honor rules as rules with periods', async () => {
      const bronze = await rule('honor-rule', 'bronze');
      const data = { ...bronze?.versions[0].data, conditions: [{ type: 'active-years', years: 12 }] };
      expect((await save({ kind: 'honor-rule', key: 'bronze', validFrom: nextYear, data })).status).toBe(200);
      const honors = t.app.get(HonorRulesService);
      expect((await honors.at(today)).rules.find((r) => r.key === 'bronze')?.conditions).toEqual([{ type: 'active-years', years: 10 }]);
      expect((await honors.at(nextYear)).rules.find((r) => r.key === 'bronze')?.conditions).toEqual([{ type: 'active-years', years: 12 }]);
    });
  });

  describe('member numbers (V-2)', () => {
    it('starts with four digits and saves prefix, digits and next number', async () => {
      expect((await api('eva', 'member-number')).body).toEqual({ prefix: '', digits: 4, nextNumber: 1, example: '0001' });
      const saved = await api('eva', 'save-member-number', { prefix: 'M-', digits: 5, nextNumber: 120 });
      expect(saved).toMatchObject({ status: 200, body: { prefix: 'M-', digits: 5, nextNumber: 120, example: 'M-00120' } });
      const log = await testDb.db.select().from(auditEntries);
      expect(log.filter((e) => e.block === 'member-number').map((e) => [e.field, e.oldValue, e.newValue])).toEqual([
        ['prefix', '', 'M-'],
        ['digits', '4', '5'],
        ['nextNumber', '1', '120'],
      ]);
    });

    it('rejects an invalid format', async () => {
      expect((await api('eva', 'save-member-number', { prefix: 'M 1', digits: 0, nextNumber: 1 })).status).toBe(400);
    });
  });

  describe('checks (V-13)', () => {
    it('starts on 1 October and saves another date with a log entry', async () => {
      expect((await api('eva', 'checks')).body).toEqual({ yearEndCheckFrom: '10-01' });
      expect((await api('eva', 'save-checks', { yearEndCheckFrom: '09-15' })).body).toEqual({ yearEndCheckFrom: '09-15' });
      const log = await testDb.db.select().from(auditEntries);
      expect(log.filter((e) => e.block === 'check-settings').map((e) => [e.field, e.oldValue, e.newValue])).toEqual([['yearEndCheckFrom', '10-01', '09-15']]);
      expect((await api('eva', 'save-checks', { yearEndCheckFrom: '13-01' })).status).toBe(400);
    });
  });

  describe('custom member fields (V-2)', () => {
    let size = '';

    it('needs the settings right and a purpose', async () => {
      expect((await api('mo', 'member-fields')).status).toBe(403);
      expect((await api('eva', 'member-fields/create', { name: 'Kleidergröße', type: 'select', options: [{ label: 'M' }] })).status).toBe(400);
      expect((await api('eva', 'member-fields/create', { name: 'Kleidergröße', type: 'select', purpose: 'kurz', options: [{ label: 'M' }] })).status).toBe(400);
    });

    it('creates, updates, reorders and deletes fields with log entries', async () => {
      const created = await api('eva', 'member-fields/create', { name: 'Kleidergröße', type: 'select', purpose: 'Bestellung der Vereinskleidung', options: [{ label: 'M' }, { label: 'L' }] });
      expect(created.status).toBe(201);
      size = created.body.id;
      const note = (await api('eva', 'member-fields/create', { name: 'Allergien', type: 'text', required: true, purpose: 'Verpflegung auf Ausflügen' })).body.id;
      expect((await api('eva', 'member-fields/create', { name: 'kleidergröße', type: 'text', purpose: 'Bestellung der Vereinskleidung' })).body.code).toBe('name-taken');
      const list = await api('eva', 'member-fields');
      expect(list.body.items).toMatchObject([
        { id: size, name: 'Kleidergröße', type: 'select', purpose: 'Bestellung der Vereinskleidung', valueCount: 0, options: [{ label: 'M' }, { label: 'L' }] },
        { id: note, name: 'Allergien', required: true },
      ]);
      const options = list.body.items[0].options;
      expect((await api('eva', `member-fields/${size}/update`, { name: 'Größe', required: false, purpose: 'Bestellung von T-Shirts und Jacken', options: [options[1], { label: 'XL' }] })).status).toBe(204);
      expect((await api('eva', 'member-fields/reorder', { fieldIds: [note, size] })).status).toBe(204);
      expect((await api('eva', 'member-fields')).body.items.map((f: { name: string; options: { label: string }[] }) => [f.name, f.options.map((o) => o.label)])).toEqual([
        ['Allergien', []],
        ['Größe', ['L', 'XL']],
      ]);
      expect((await api('eva', `member-fields/${note}/delete`, {})).status).toBe(204);
      expect((await api('eva', `member-fields/${note}/delete`, {})).status).toBe(404);
      const log = (await testDb.db.select().from(auditEntries)).filter((e) => e.block === 'member-fields').map((e) => e.field);
      expect(log).toEqual(expect.arrayContaining(['Kleidergröße.purpose', 'Kleidergröße.name', 'Allergien']));
    });

    it('does not mix member fields with score fields', async () => {
      const [{ n }] = (await testDb.db.execute(sql`select count(*) as n from field_definitions where entity = 0`))[0] as unknown as { n: number }[];
      expect(Number(n)).toBe(0);
    });
  });
});
