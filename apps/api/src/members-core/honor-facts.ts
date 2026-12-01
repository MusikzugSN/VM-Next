import { addDays, EXITED_STATUS_KEY, type HonorFacts, type Period, type StatuteContent } from '@vm-web/shared';
import type { MemberFactsRow } from './honor-facts.repository';

function periods(statuses: MemberFactsRow['statuses'], keep: (key: string) => boolean): Period[] {
  return statuses.flatMap((s, i) => {
    if (!keep(s.statusKey)) return [];
    const next = statuses[i + 1];
    const to = s.validTo ?? (next ? addDays(next.validFrom, -1) : null);
    return [{ from: s.validFrom, to }];
  });
}

export function isExitedOn(row: MemberFactsRow, date: string): boolean {
  return [...row.statuses].reverse().find((s) => s.validFrom <= date)?.statusKey === EXITED_STATUS_KEY;
}

export function honorFactsOf(row: MemberFactsRow, content: StatuteContent): HonorFacts {
  const active = new Set(content.statuses.filter((s) => s.countsAsActive).map((s) => s.key));
  return {
    birthDate: row.birthDate,
    activePeriods: periods(row.statuses, (key) => active.has(key)),
    memberPeriods: periods(row.statuses, (key) => key !== EXITED_STATUS_KEY),
    offices: row.offices,
    qualifications: row.qualifications,
    honors: row.honors,
  };
}
