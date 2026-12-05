import { APP_INTERCEPTOR } from '@nestjs/core';
import { asc, sql } from 'drizzle-orm';
import type { StatuteContent } from '@vm-web/shared';
import { uuidv7 } from '../common/ids/uuid-v7';
import { todayIn } from '../common/time/today';
import { auditEntries, statuteVersions } from '../db/schema';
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
import { DEFAULT_STATUTE_CONTENT } from './statute-defaults';
import { HonorFactsRepository } from '../members-core/honor-facts.repository';
import { CheckSettingsRepository } from './check-settings.repository';
import { HonorRulesRepository } from './honor-rules.repository';
import { HonorRulesService } from './honor-rules.service';
import { QualificationTypesRepository } from './qualification-types.repository';
import { QualificationTypesService } from './qualification-types.service';
import { CheckSettingsService } from './check-settings.service';
import { MemberNumberRepository } from './member-number.repository';
import { MemberNumberService } from './member-number.service';
import { StatuteRepository } from './statute.repository';
import { StatuteService } from './statute.service';
import { MemberFieldsRepository } from './member-fields.repository';
import { MemberFieldsService } from './member-fields.service';

const TIMEZONE = 'Europe/Berlin';

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

describe.skipIf(!TEST_DATABASE_URL)('Einstellungen Mitglieder – Satzung & Beitragsordnung (TEST_DATABASE_URL)', () => {
  let testDb: TestDatabase;
  let t: TestApp;
  const ids = {} as Record<string, string>;
  const today = todayIn(TIMEZONE);
  const nextYear = addDays(today, 40);
  const later = addDays(today, 400);

  beforeAll(async () => {
    testDb = await createTestDatabase('member_settings');
    const b = new LibraryBuilder(testDb.db);
    ids.root = await b.ensemble('Verein', null);
    ids.orchestra = await b.ensemble('Hauptorchester', ids.root);
    const secretary = await b.role('Schriftführung', ['member.settings']);
    const writer = await b.role('Mitgliederpflege', ['member.delete']);
    ids.eva = await b.user('Eva');
    ids.mo = await b.user('Mo');
    ids.ada = await b.user('Ada', { isAdmin: true });
    await b.member(ids.eva, ids.orchestra, secretary);
    await b.member(ids.mo, ids.root, writer);

    t = await createTestApp(
      {
        controllers: [MemberSettingsController],
        providers: [StatuteService, StatuteRepository, MemberNumberService, MemberNumberRepository, CheckSettingsService, CheckSettingsRepository, QualificationTypesService, QualificationTypesRepository, HonorRulesService, HonorRulesRepository, ConsentTypesService, ConsentRepository, ActiveMembersRepository, RetentionService, RetentionRepository, JoinSettingsService, JoinSettingsRepository, MemberFieldsService, MemberFieldsRepository, MailService, { provide: MAIL_TRANSPORT, useValue: null }, HonorFactsRepository, MemberScopeService, AuditRecorder, AuditRepository, { provide: APP_INTERCEPTOR, useClass: AuditInterceptor }],
      },
      { database: testDb.db, config: { APP_TIMEZONE: TIMEZONE } },
    );
  });

  afterAll(async () => {
    await t?.close();
    await testDb?.close();
  });

  type Who = 'eva' | 'mo' | 'ada';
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
  const insertVersion = async (validFrom: string, content: StatuteContent) => {
    const id = uuidv7();
    await testDb.db.insert(statuteVersions).values({ id, validFrom, note: null, content });
    return id;
  };

  describe('permissions (V-46)', () => {
    it('needs member.settings for every endpoint', async () => {
      const someId = uuidv7();
      const matrix: Array<[Who | null, string, unknown, number]> = [
        [null, 'statute/versions', undefined, 401],
        ['mo', 'statute/versions', undefined, 403],
        ['mo', `statute/${someId}`, undefined, 403],
        ['mo', 'statute/create-version', { validFrom: nextYear }, 403],
        ['mo', `statute/${someId}/save`, { validFrom: nextYear, note: null, content: DEFAULT_STATUTE_CONTENT }, 403],
        ['mo', `statute/${someId}/discard`, {}, 403],
        ['eva', 'statute/versions', undefined, 200],
        ['ada', 'statute/versions', undefined, 200],
        ['eva', `statute/${someId}`, undefined, 404],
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

  describe('versions (V-46, V-5, V-6, V-7, V-10, V-49)', () => {
    let currentId: string;
    let plannedId: string;
    const current: StatuteContent = { ...DEFAULT_STATUTE_CONTENT, voting: { minAge: 18 } };

    it('starts without versions', async () => {
      expect((await api('eva', 'statute/versions')).body).toEqual({ items: [] });
    });

    it('creates only versions that start after today', async () => {
      for (const validFrom of [today, addDays(today, -1)]) {
        const res = await api('eva', 'statute/create-version', { validFrom });
        expect(res).toMatchObject({ status: 400, body: { code: 'validation-failed', errors: [{ path: '/body/validFrom' }] } });
      }
    });

    it('copies the version in effect on the new start date', async () => {
      currentId = await insertVersion('2020-01-01', current);
      const created = await api('eva', 'statute/create-version', { validFrom: nextYear, note: 'JHV 14.03.2026' });
      expect(created.status).toBe(201);
      plannedId = created.body.id;

      const details = await api('eva', `statute/${plannedId}`);
      expect(details.body).toMatchObject({ id: plannedId, validFrom: nextYear, state: 'planned', note: 'JHV 14.03.2026', content: current });
      expect(details.body.previous).toEqual({ validFrom: '2020-01-01', content: current });
    });

    it('rejects a second version on the same date', async () => {
      expect(await api('eva', 'statute/create-version', { validFrom: nextYear })).toMatchObject({ status: 409, body: { code: 'version-date-taken' } });
    });

    it('lists the versions newest first with their state', async () => {
      expect((await api('eva', 'statute/versions')).body.items).toEqual([
        { id: plannedId, validFrom: nextYear, state: 'planned', note: 'JHV 14.03.2026' },
        { id: currentId, validFrom: '2020-01-01', state: 'current', note: null },
      ]);
    });

    it('saves the whole content of a planned version and logs every changed part', async () => {
      const content: StatuteContent = {
        ...current,
        models: current.models.map((m) => (m.key === 'active' ? { ...m, annualFeeCents: 6600 } : m)),
        federation: { name: 'Blasmusikverband', automaticMembership: true, reportedFields: ['name', 'birthDate', 'entryDate', 'status', 'address'] },
      };
      const res = await api('eva', `statute/${plannedId}/save`, { validFrom: nextYear, note: 'JHV 14.03.2026', content });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ id: plannedId, state: 'planned', content });

      const log = await testDb.db.select().from(auditEntries).orderBy(asc(auditEntries.at), asc(auditEntries.field));
      const saved = log.filter((e) => e.field?.startsWith(`${nextYear}.`));
      expect(saved.map((e) => e.field)).toEqual([`${nextYear}.federation`, `${nextYear}.models`]);
      expect(saved.every((e) => e.kind === 'change' && e.block === 'statute' && e.userName === 'Eva' && e.memberId === null)).toBe(true);
      expect(JSON.parse(saved[1].oldValue ?? '')[0].annualFeeCents).toBeNull();
      expect(JSON.parse(saved[1].newValue ?? '')[0].annualFeeCents).toBe(6600);
    });

    it('validates the content', async () => {
      const content = { ...current, statuses: current.statuses.filter((s) => s.key !== 'exited') };
      expect((await api('eva', `statute/${plannedId}/save`, { validFrom: nextYear, note: null, content })).status).toBe(400);
    });

    it('moves a planned version to another date, but not into the past', async () => {
      expect((await api('eva', `statute/${plannedId}/save`, { validFrom: today, note: null, content: current })).status).toBe(400);
      const moved = await api('eva', `statute/${plannedId}/save`, { validFrom: later, note: null, content: current });
      expect(moved.body).toMatchObject({ validFrom: later, note: null });
    });

    it('keeps versions that are in effect read-only', async () => {
      expect(await api('eva', `statute/${currentId}/save`, { validFrom: later, note: null, content: current })).toMatchObject({ status: 409, body: { code: 'version-not-planned' } });
      expect(await api('eva', `statute/${currentId}/discard`, {})).toMatchObject({ status: 409, body: { code: 'version-not-planned' } });
      expect((await api('eva', `statute/${currentId}`)).body.content).toEqual(current);
    });

    it('discards a planned version', async () => {
      expect((await api('eva', `statute/${plannedId}/discard`, {})).status).toBe(204);
      expect((await api('eva', `statute/${plannedId}`)).status).toBe(404);
      expect((await api('eva', `statute/${plannedId}/discard`, {})).status).toBe(404);
      const log = await testDb.db.select().from(auditEntries);
      expect(log.some((e) => e.field === 'version' && e.oldValue === later && e.newValue === null)).toBe(true);
    });
  });

  describe('StatuteService.at (V-46)', () => {
    it('uses the version valid at the date, the earliest before all versions', async () => {
      const service = t.app.get(StatuteService);
      expect((await service.at('2025-06-01')).voting.minAge).toBe(18);
      expect((await service.at('1999-01-01')).voting.minAge).toBe(18);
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
