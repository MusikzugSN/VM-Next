import { DEFAULT_STATUTE_CONTENT } from '../member-settings/statute-defaults';
import { ageStructure, associationStats, development, roundEvents, statusOn, votingList, type ReportMember, type StatusRow } from './report-engine';

const EXITED = 'exited';
let n = 0;
const member = (extra: Partial<ReportMember> & { statuses?: StatusRow[] } = {}): ReportMember => ({
  id: `m${++n}`,
  firstName: `Vorname${n}`,
  lastName: `Nachname${n}`,
  birthDate: '1990-06-15',
  gender: 'female',
  entryDate: '2010-01-01',
  statuses: [{ statusKey: 'active', validFrom: '2010-01-01', validTo: null, exitReasonKey: null }],
  ...extra,
});
const exitedOn = (from: string, exitFrom: string, reason: string | null, key = 'active'): StatusRow[] => [
  { statusKey: key, validFrom: from, validTo: exitFrom.replace(/\d{2}$/, (d) => String(Number(d) - 1).padStart(2, '0')), exitReasonKey: null },
  { statusKey: EXITED, validFrom: exitFrom, validTo: null, exitReasonKey: reason },
];

describe('report engine', () => {
  it('finds the status valid on a day', () => {
    const m = member({ statuses: [{ statusKey: 'active', validFrom: '2020-01-01', validTo: '2022-12-31', exitReasonKey: null }, { statusKey: 'passive', validFrom: '2023-01-01', validTo: null, exitReasonKey: null }] });
    expect(statusOn(m, '2019-12-31')).toBeNull();
    expect(statusOn(m, '2022-12-31')?.statusKey).toBe('active');
    expect(statusOn(m, '2023-01-01')?.statusKey).toBe('passive');
  });

  it('counts the association statistics by age group, gender and active/passive (V-35)', () => {
    const members = [
      member({ birthDate: '2010-01-01', gender: 'male' }),
      member({ birthDate: '1950-01-01', gender: null, statuses: [{ statusKey: 'passive', validFrom: '2000-01-01', validTo: null, exitReasonKey: null }] }),
      member({ birthDate: null }),
      member({ statuses: exitedOn('2000-01-01', '2020-01-01', 'relocation') }),
    ];
    const stats = associationStats(members, '2027-01-01', DEFAULT_STATUTE_CONTENT, EXITED);
    expect(stats.groups.map((g) => g.group)).toEqual([
      { min: 0, max: 18 },
      { min: 19, max: 27 },
      { min: 28, max: 40 },
      { min: 41, max: 60 },
      { min: 61, max: null },
    ]);
    expect(stats.groups[0]).toMatchObject({ active: { male: 1 }, total: 1 });
    expect(stats.groups[4]).toMatchObject({ passive: { unknown: 1 }, total: 1 });
    expect(stats.withoutBirthDate).toMatchObject({ active: { female: 1 }, total: 1 });
    expect(stats.totals.total).toBe(3);
  });

  it('balances the development of a year with entries, exits and deaths (V-36)', () => {
    const members = [
      member(),
      member({ entryDate: '2026-03-01', statuses: [{ statusKey: 'active', validFrom: '2026-03-01', validTo: null, exitReasonKey: null }] }),
      member({ statuses: exitedOn('2010-01-01', '2026-07-01', 'relocation') }),
      member({ statuses: exitedOn('2010-01-01', '2026-09-01', 'deceased') }),
      member({ statuses: exitedOn('2010-01-01', '2025-09-01', 'time') }),
    ];
    const result = development(members, 2026, DEFAULT_STATUTE_CONTENT, EXITED);
    expect(result).toMatchObject({ startCount: 3, endCount: 2, entries: 1, exits: 1, deaths: 1, net: -1 });
    expect(result.exitReasons.map((r) => [r.key, r.name, r.count])).toEqual([
      ['relocation', 'Umzug', 1],
      ['deceased', 'Verstorben', 1],
    ]);
  });

  it('counts a re-entry as entry so the balance adds up (V-36)', () => {
    const back = member({
      statuses: [
        { statusKey: 'active', validFrom: '2010-01-01', validTo: '2026-01-31', exitReasonKey: null },
        { statusKey: EXITED, validFrom: '2026-02-01', validTo: '2026-05-31', exitReasonKey: 'time' },
        { statusKey: 'active', validFrom: '2026-06-01', validTo: null, exitReasonKey: null },
      ],
    });
    const result = development([back], 2026, DEFAULT_STATUTE_CONTENT, EXITED);
    expect(result).toMatchObject({ startCount: 1, entries: 1, exits: 1, endCount: 1 });
    expect(result.startCount + result.entries - result.exits - result.deaths).toBe(result.endCount);
  });

  it('lists members without entry date apart from the entries (V-36)', () => {
    const imported = member({ entryDate: null, statuses: [{ statusKey: 'active', validFrom: '2026-12-01', validTo: null, exitReasonKey: null }] });
    const result = development([member(), imported], 2026, DEFAULT_STATUTE_CONTENT, EXITED);
    expect(result).toMatchObject({ startCount: 1, entries: 0, withoutEntryDate: 1, endCount: 2 });
    expect(development([imported], 2025, DEFAULT_STATUTE_CONTENT, EXITED).withoutEntryDate).toBe(0);
  });

  it('groups the age structure and reports average, youngest and oldest (V-37)', () => {
    const result = ageStructure([member({ birthDate: '2016-01-01' }), member({ birthDate: '1956-01-01', gender: 'male' }), member({ birthDate: null })], '2026-12-31', EXITED);
    expect(result).toMatchObject({ withoutBirthDate: 1, averageAge: 40, youngest: 10, oldest: 70 });
    expect(result.groups[0]).toMatchObject({ group: { min: 0, max: 15 }, counts: { female: 1 }, total: 1 });
    expect(result.groups[result.groups.length - 1]).toMatchObject({ group: { min: 66, max: null }, counts: { male: 1 }, total: 1 });
  });

  it('lists round birthdays and anniversaries while the member is in the club (V-38)', () => {
    const anna = member({ birthDate: '1976-05-09', entryDate: '2001-02-01' });
    const gone = member({ birthDate: '1976-11-01', statuses: exitedOn('2000-01-01', '2026-06-01', 'time') });
    const events = roundEvents([anna, gone], 2026, EXITED);
    expect(events.map((e) => [e.member.id, e.kind, e.on, e.years])).toEqual([
      [anna.id, 'anniversary', '2026-02-01', 25],
      [anna.id, 'birthday', '2026-05-09', 50],
    ]);
  });

  it('lists voters alphabetically and counts who is left out (V-39)', () => {
    const content = { ...DEFAULT_STATUTE_CONTENT, voting: { minAge: 16 } };
    const members = [
      member({ lastName: 'Zander', firstName: 'Anna' }),
      member({ lastName: 'Becker', firstName: 'Ben' }),
      member({ birthDate: '2015-01-01' }),
      member({ birthDate: null }),
      member({ statuses: [{ statusKey: 'unknown', validFrom: '2000-01-01', validTo: null, exitReasonKey: null }] }),
    ];
    const result = votingList(members, '2027-03-13', content, EXITED);
    expect(result.items.map((i) => i.member.name)).toEqual(['Becker, Ben', 'Zander, Anna']);
    expect(result.notListed).toEqual([
      { reason: 'status', count: 1 },
      { reason: 'age', count: 1 },
      { reason: 'no-birth-date', count: 1 },
    ]);
  });
});
