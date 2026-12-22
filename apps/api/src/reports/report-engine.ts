import {
  addDays,
  AGE_STRUCTURE_LIMITS,
  ageGroupIndex,
  ageGroupsFrom,
  ageOn,
  averageAge,
  dayInYear,
  DECEASED_REASON_KEY,
  isRoundAnniversary,
  isRoundBirthday,
  yearsReached,
  type AgeStructureResponse,
  type AssociationStatsResponse,
  type BirthdaysResponse,
  type DevelopmentResponse,
  type GenderCounts,
  type ReportGender,
  type StatuteContent,
  type VotingListResponse,
} from '@vm-web/shared';

export interface StatusRow {
  statusKey: string;
  validFrom: string;
  validTo: string | null;
  exitReasonKey: string | null;
}

export interface ReportMember {
  id: string;
  firstName: string;
  lastName: string;
  birthDate: string | null;
  gender: string | null;
  entryDate: string | null;
  statuses: readonly StatusRow[];
}

type Counts = Omit<AssociationStatsResponse, 'complete' | 'date'>;

export function statusOn(member: ReportMember, date: string): StatusRow | null {
  let current: StatusRow | null = null;
  for (const row of member.statuses) {
    if (row.validFrom > date || (row.validTo !== null && row.validTo < date)) continue;
    if (!current || row.validFrom > current.validFrom) current = row;
  }
  return current;
}

export function inStock(member: ReportMember, date: string, exitedKey: string): boolean {
  const status = statusOn(member, date);
  return status !== null && status.statusKey !== exitedKey;
}

export function genderOf(value: string | null): ReportGender {
  return value === 'female' || value === 'male' || value === 'diverse' ? value : 'unknown';
}

export const emptyCounts = (): GenderCounts => ({ female: 0, male: 0, diverse: 0, unknown: 0 });

export function associationStats(members: readonly ReportMember[], date: string, content: StatuteContent, exitedKey: string): Counts {
  const groups = ageGroupsFrom(content.federation.ageGroups);
  const rows = groups.map((group) => ({ group, active: emptyCounts(), passive: emptyCounts(), total: 0 }));
  const withoutBirthDate = { active: emptyCounts(), passive: emptyCounts(), total: 0 };
  const totals = { active: emptyCounts(), passive: emptyCounts(), total: 0 };
  for (const member of members) {
    const status = statusOn(member, date);
    if (!status || status.statusKey === exitedKey) continue;
    const side = content.statuses.find((s) => s.key === status.statusKey)?.countsAsActive ? 'active' : 'passive';
    const gender = genderOf(member.gender);
    const row = member.birthDate ? rows[ageGroupIndex(groups, ageOn(member.birthDate, date))] : withoutBirthDate;
    row[side][gender]++;
    row.total++;
    totals[side][gender]++;
    totals.total++;
  }
  return { groups: rows, withoutBirthDate, totals };
}

export function development(members: readonly ReportMember[], year: number, content: StatuteContent, exitedKey: string): Omit<DevelopmentResponse, 'complete'> {
  const first = `${year}-01-01`;
  const last = `${year}-12-31`;
  const before = addDays(first, -1);
  let startCount = 0;
  let endCount = 0;
  let entries = 0;
  let withoutEntryDate = 0;
  const reasons = new Map<string | null, number>();
  for (const member of members) {
    if (inStock(member, before, exitedKey)) startCount++;
    if (inStock(member, last, exitedKey)) endCount++;
    const ordered = [...member.statuses].sort((a, b) => a.validFrom.localeCompare(b.validFrom));
    ordered.forEach((row, index) => {
      const previous = ordered[index - 1];
      const joins = row.statusKey !== exitedKey && (!previous || previous.statusKey === exitedKey);
      if (!joins || row.validFrom < first || row.validFrom > last) return;
      if (!previous && !member.entryDate) withoutEntryDate++;
      else entries++;
    });
    for (const row of member.statuses) {
      if (row.statusKey !== exitedKey) continue;
      const exitDay = addDays(row.validFrom, -1);
      if (exitDay < first || exitDay > last) continue;
      reasons.set(row.exitReasonKey, (reasons.get(row.exitReasonKey) ?? 0) + 1);
    }
  }
  const deaths = reasons.get(DECEASED_REASON_KEY) ?? 0;
  const exits = [...reasons.values()].reduce((a, b) => a + b, 0) - deaths;
  return {
    year,
    startCount,
    endCount,
    entries,
    withoutEntryDate,
    exits,
    deaths,
    net: endCount - startCount,
    exitReasons: [...reasons]
      .map(([key, count]) => ({ key, name: content.exitReasons.find((r) => r.key === key)?.name ?? null, count }))
      .sort((a, b) => b.count - a.count || (a.name ?? '').localeCompare(b.name ?? '')),
  };
}

export function ageStructure(members: readonly ReportMember[], date: string, exitedKey: string): Omit<AgeStructureResponse, 'complete' | 'date'> {
  const groups = ageGroupsFrom(AGE_STRUCTURE_LIMITS);
  const rows = groups.map((group) => ({ group, counts: emptyCounts(), total: 0 }));
  const ages: number[] = [];
  let withoutBirthDate = 0;
  for (const member of members) {
    if (!inStock(member, date, exitedKey)) continue;
    if (!member.birthDate) {
      withoutBirthDate++;
      continue;
    }
    const age = ageOn(member.birthDate, date);
    ages.push(age);
    const row = rows[ageGroupIndex(groups, age)];
    row.counts[genderOf(member.gender)]++;
    row.total++;
  }
  return {
    groups: rows,
    withoutBirthDate,
    averageAge: averageAge(ages),
    youngest: ages.length ? ages.reduce((a, b) => Math.min(a, b)) : null,
    oldest: ages.length ? ages.reduce((a, b) => Math.max(a, b)) : null,
  };
}

export type RoundEvent = Omit<BirthdaysResponse['items'][number], 'member'> & { member: ReportMember };

export function roundEvents(members: readonly ReportMember[], year: number, exitedKey: string): RoundEvent[] {
  const events: RoundEvent[] = [];
  for (const member of members) {
    if (member.birthDate) {
      const on = dayInYear(member.birthDate, year);
      const years = yearsReached(member.birthDate, year);
      if (isRoundBirthday(years) && inStock(member, on, exitedKey)) events.push({ member, kind: 'birthday', on, years });
    }
    if (member.entryDate) {
      const on = dayInYear(member.entryDate, year);
      const years = yearsReached(member.entryDate, year);
      if (isRoundAnniversary(years) && inStock(member, on, exitedKey)) events.push({ member, kind: 'anniversary', on, years });
    }
  }
  return events.sort((a, b) => a.on.localeCompare(b.on) || a.member.lastName.localeCompare(b.member.lastName, 'de'));
}

export function votingList(members: readonly ReportMember[], date: string, content: StatuteContent, exitedKey: string): Omit<VotingListResponse, 'complete' | 'date'> {
  const minAge = content.voting.minAge;
  const excluded = { status: 0, age: 0, 'no-birth-date': 0 };
  const items: VotingListResponse['items'] = [];
  const sorted = [...members].sort((a, b) => a.lastName.localeCompare(b.lastName, 'de') || a.firstName.localeCompare(b.firstName, 'de'));
  for (const member of sorted) {
    const status = statusOn(member, date);
    if (!status || status.statusKey === exitedKey) continue;
    const definition = content.statuses.find((s) => s.key === status.statusKey);
    if (!definition?.canVote) excluded.status++;
    else if (!member.birthDate && minAge > 0) excluded['no-birth-date']++;
    else if (member.birthDate && ageOn(member.birthDate, date) < minAge) excluded.age++;
    else items.push({ member: { id: member.id, name: `${member.lastName}, ${member.firstName}` }, status: definition.name, birthDate: member.birthDate });
  }
  return { minAge, items, notListed: (['status', 'age', 'no-birth-date'] as const).filter((reason) => excluded[reason] > 0).map((reason) => ({ reason, count: excluded[reason] })) };
}
