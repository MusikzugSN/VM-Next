import { addDays } from '@vm-web/shared';
import { and, eq } from 'drizzle-orm';
import { uuidv7 } from '../common/ids/uuid-v7';
import { todayIn } from '../common/time/today';
import { auditEntries, clubSettings, memberEnsembles, memberQualifications, members, memberStatusHistory, qualificationTypes } from '../db/schema';
import { ConsentRepository } from '../members-core/consents/consent.repository';
import { LibraryBuilder } from '../testing/library-builder';
import { MEMBER_TEST_PROVIDERS, registerMemberResolver } from '../testing/member-providers';
import { createTestApp, type TestApp } from '../testing/test-app';
import { createTestDatabase, TEST_DATABASE_URL, type TestDatabase } from '../testing/test-database';
import { ReportsController } from './reports.controller';
import { ReportsRepository } from './reports.repository';
import { ReportsService } from './reports.service';

const TIMEZONE = 'Europe/Berlin';
type Who = 'rita' | 'yuna' | 'nina' | 'ada';

describe.skipIf(!TEST_DATABASE_URL)('Berichte (TEST_DATABASE_URL)', () => {
  let testDb: TestDatabase;
  let t: TestApp;
  const today = todayIn(TIMEZONE);
  const year = Number(today.slice(0, 4));
  const ens = {} as Record<'root' | 'orchestra' | 'youth', string>;
  const ids = {} as Record<Who, string>;
  const m = {} as Record<'anna' | 'bert' | 'kim' | 'otto' | 'gone' | 'solo', string>;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const api = async (who: Who, path: string): Promise<{ status: number; body: any; type: string | null; disposition: string | null }> => {
    const res = await fetch(`${t.baseUrl}/${path}`, { headers: await t.loginAs({ userId: ids[who] }) });
    const type = res.headers.get('content-type');
    const disposition = res.headers.get('content-disposition');
    if (type?.includes('json')) return { status: res.status, body: await res.json(), type, disposition };
    return { status: res.status, body: (await res.arrayBuffer()).byteLength, type, disposition };
  };

  const insertMember = async (firstName: string, lastName: string, ensembleIds: string[], statuses: { key: string; from: string; to?: string; reason?: string }[], extra: Partial<typeof members.$inferInsert> = {}) => {
    const id = uuidv7();
    await testDb.db.insert(members).values({ id, memberNumber: `R-${firstName}`, firstName, lastName, birthDate: '1980-05-05', gender: 'female', entryDate: statuses[0].from, ...extra });
    for (const ensembleId of ensembleIds) await testDb.db.insert(memberEnsembles).values({ id: uuidv7(), memberId: id, ensembleId, validFrom: '2000-01-01' });
    for (const s of statuses) await testDb.db.insert(memberStatusHistory).values({ id: uuidv7(), memberId: id, statusKey: s.key, validFrom: s.from, validTo: s.to ?? null, exitReasonKey: s.reason ?? null });
    return id;
  };

  beforeAll(async () => {
    testDb = await createTestDatabase('reports');
    const b = new LibraryBuilder(testDb.db);
    ens.root = await b.ensemble('Verein', null);
    ens.orchestra = await b.ensemble('Hauptorchester', ens.root);
    ens.youth = await b.ensemble('Jugendorchester', ens.root);
    await testDb.db.insert(clubSettings).values({ clubName: 'Musikverein Talheim' });
    ids.rita = await b.user('Rita');
    ids.yuna = await b.user('Yuna');
    ids.nina = await b.user('Nina');
    ids.ada = await b.user('Ada', { isAdmin: true });
    await b.member(ids.rita, ens.orchestra, await b.role('Berichte', ['member.read', 'member.reports']));
    await b.member(ids.yuna, ens.orchestra, await b.role('Lesen', ['member.read']));
    await b.member(ids.nina, ens.orchestra, await b.role('Nur Berichte', ['member.reports']));

    m.anna = await insertMember('Anna', 'Zander', [ens.orchestra], [{ key: 'active', from: `${year - 25}-03-01` }], { birthDate: `${year - 50}-06-01` });
    m.bert = await insertMember('Bert', 'Becker', [ens.orchestra], [{ key: 'passive', from: `${year - 1}-02-01` }], { gender: 'male', birthDate: `${year - 70}-06-15` });
    m.kim = await insertMember('Kim', 'Klein', [ens.orchestra], [{ key: 'active', from: `${year - 3}-01-01` }], { birthDate: `${year - 12}-02-02`, gender: 'diverse' });
    m.otto = await insertMember('Otto', 'Ohne', [ens.youth], [{ key: 'active', from: `${year - 3}-01-01` }]);
    m.gone = await insertMember('Gerd', 'Gegangen', [ens.orchestra], [
      { key: 'active', from: '2000-01-01', to: `${year - 1}-03-31` },
      { key: 'exited', from: `${year - 1}-04-01`, reason: 'relocation' },
    ]);
    m.solo = await insertMember('Sina', 'Solo', [], [{ key: 'passive', from: '2015-01-01' }], { birthDate: null });

    t = await createTestApp({ controllers: [ReportsController], providers: [...MEMBER_TEST_PROVIDERS, ReportsService, ReportsRepository] }, { database: testDb.db, config: { APP_TIMEZONE: TIMEZONE } });
    registerMemberResolver(t);

    const consents = t.app.get(ConsentRepository);
    const birthdayType = await consents.ensureEffectType('birthday-list', 'Geburtstagsliste', 'Text', '2000-01-01');
    await consents.record({ memberId: m.anna, consentTypeId: birthdayType, decision: 'granted', form: 'paper', decidedOn: '2020-01-01', grantedByName: null, recordedBy: null });
    await consents.record({ memberId: m.bert, consentTypeId: birthdayType, decision: 'revoked', form: 'paper', decidedOn: '2020-01-01', grantedByName: null, recordedBy: null });

    const typeId = uuidv7();
    await testDb.db.insert(qualificationTypes).values({ id: typeId, name: 'Juleica', category: 'Jugend', expires: true, validityMonths: 36, reminderMonths: 2, position: 1 });
    await testDb.db.insert(memberQualifications).values({ id: uuidv7(), memberId: m.anna, typeId, acquiredOn: addDays(today, -1000), validUntil: addDays(today, 20) });
  });

  afterAll(async () => {
    await t?.close();
    await testDb?.close();
  });

  it('needs member.reports and marks results from some ensembles as incomplete (V-56)', async () => {
    expect((await api('yuna', 'reports/catalog')).status).toBe(403);
    expect((await api('rita', 'reports/catalog')).body).toMatchObject({ complete: false, canHonors: true });
    expect((await api('ada', 'reports/catalog')).body.complete).toBe(true);
    expect((await api('nina', `reports/age-structure?date=${today}`)).body.groups.reduce((s: number, g: { total: number }) => s + g.total, 0)).toBe(0);
  });

  it('counts the association statistics only for readable members (V-35)', async () => {
    const own = (await api('rita', `reports/association-stats?date=${today}`)).body;
    expect(own.totals).toMatchObject({ total: 4, active: { female: 1, diverse: 1 }, passive: { male: 1, female: 1 } });
    expect(own.withoutBirthDate.total).toBe(1);
    expect((await api('ada', `reports/association-stats?date=${today}`)).body.totals.total).toBe(5);
    expect((await api('rita', 'reports/association-stats?date=kaputt')).status).toBe(400);
  });

  it('shows the development of a year (V-36)', async () => {
    const result = (await api('rita', `reports/development?year=${year - 1}`)).body;
    expect(result).toMatchObject({ entries: 1, exits: 1, deaths: 0, exitReasons: [{ key: 'relocation', name: 'Umzug', count: 1 }] });
    expect(result.net).toBe(result.endCount - result.startCount);
  });

  it('lists round birthdays only with consent (V-38)', async () => {
    const result = (await api('rita', `reports/birthdays-anniversaries?year=${year}`)).body;
    expect(result.items.map((i: { member: { id: string }; kind: string; years: number }) => [i.member.id, i.kind, i.years])).toEqual([
      [m.anna, 'anniversary', 25],
      [m.anna, 'birthday', 50],
    ]);
    expect(result.withoutConsent).toBe(1);
  });

  it('lists voters alphabetically at the meeting date (V-39)', async () => {
    const result = (await api('rita', `reports/voting-list?date=${today}`)).body;
    expect(result.items.map((i: { member: { name: string } }) => i.member.name)).toEqual(['Becker, Bert', 'Zander, Anna']);
    expect(result.notListed).toEqual([
      { reason: 'age', count: 1 },
      { reason: 'no-birth-date', count: 1 },
    ]);
  });

  it('shows qualifications and data quality (V-41, V-42)', async () => {
    expect((await api('rita', `reports/qualifications?date=${today}`)).body).toMatchObject({ items: [{ member: { id: m.anna }, qualification: 'Juleica', state: 'expiring' }], criminalRecords: null });
    expect((await api('ada', `reports/qualifications?date=${today}`)).body.criminalRecords).toEqual([]);
    const quality = (await api('rita', 'reports/data-quality')).body;
    expect(quality.quality.filter((i: { kind: string }) => i.kind === 'open-consents').map((i: { member: { id: string } }) => i.member.id).sort()).toEqual([m.kim, m.solo].sort());
    expect(quality.quality.some((i: { member: { id: string } }) => i.member.id === m.otto)).toBe(false);
  });

  it('exports every report as PDF and XLSX and logs the people in it (V-43)', async () => {
    await testDb.db.delete(auditEntries);
    const pdf = await api('rita', `reports/voting-list/export?format=pdf&date=${today}`);
    expect(pdf).toMatchObject({ status: 200, type: 'application/pdf' });
    expect(pdf.disposition).toContain(`stimmrechtsliste-${today}.pdf`);
    const logged = await testDb.db.select().from(auditEntries).where(and(eq(auditEntries.kind, 'export'), eq(auditEntries.block, 'reports')));
    expect(logged.map((e) => e.memberId).sort()).toEqual([m.anna, m.bert].sort());
    for (const report of ['association-stats', 'development', 'age-structure', 'birthdays-anniversaries', 'qualifications', 'data-quality']) {
      const xlsx = await api('rita', `reports/${report}/export?format=xlsx&year=${year}&date=${today}`);
      expect([report, xlsx.status, xlsx.type]).toEqual([report, 200, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']);
    }
    expect((await api('rita', 'reports/unknown/export?format=pdf')).status).toBe(400);
    expect((await api('yuna', 'reports/development/export?format=pdf')).status).toBe(403);
  });
});
