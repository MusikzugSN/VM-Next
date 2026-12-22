import { RULE_SINCE_ALWAYS, type RuleData, type RuleItem, type RuleKind, type RuleVersion } from '@vm-web/shared';

import { EMPTY_HONOR_RULE } from './honor-rule-fields';
import { nextDay, previousDay } from './rule-format';

export type RuleMode = 'from' | 'correct';

export interface RuleDraft {
  mode: RuleMode;
  versionId: string | null;
  validFrom: string;
  validTo: string | null;
  data: RuleData;
}

export function latestVersion(item: RuleItem): RuleVersion {
  return item.versions[item.versions.length - 1];
}

export function nextStart(item: RuleItem, today: string): string {
  const latest = latestVersion(item);
  return latest.validFrom >= today ? nextDay(latest.validFrom) : today;
}

export function endsPreviousOn(item: RuleItem | null, draft: RuleDraft): string | null {
  if (!item || draft.mode !== 'from') return null;
  const latest = latestVersion(item);
  if (latest.validFrom >= draft.validFrom) return null;
  return latest.validTo === null || latest.validTo >= draft.validFrom ? previousDay(draft.validFrom) : null;
}

export function draftFor(item: RuleItem, version: RuleVersion, today: string): RuleDraft {
  const data = structuredClone(version.data);
  if (version.state === 'current' && version === latestVersion(item)) return { mode: 'from', versionId: version.id, validFrom: nextStart(item, today), validTo: null, data };
  return { mode: 'correct', versionId: version.id, validFrom: version.validFrom, validTo: version.validTo, data };
}

export function withMode(item: RuleItem, version: RuleVersion, draft: RuleDraft, mode: RuleMode, today: string): RuleDraft {
  if (mode === 'from') return { ...draft, mode, validFrom: nextStart(item, today), validTo: null };
  return { ...draft, mode, validFrom: version.validFrom, validTo: version.validTo };
}

export function newDraft(kind: RuleKind, today: string): RuleDraft {
  return { mode: 'from', versionId: null, validFrom: today, validTo: null, data: emptyData(kind) };
}

export function emptyData(kind: RuleKind): RuleData {
  switch (kind) {
    case 'model':
      return { name: '', annualFeeCents: null, feeIsMinimum: false, dueOn: '01-01', group: null, untilAge: null, successorKey: null };
    case 'status':
      return { name: '', countsAsActive: false, canVote: false };
    case 'exit-reason':
      return { name: '', requiresNotice: true };
    case 'honor-rule':
      return structuredClone(EMPTY_HONOR_RULE);
    case 'notice':
      return { amount: 6, unit: 'weeks', until: 'quarter-end' };
    case 'age-limits':
      return { childUntil: 18, trainingUntil: 25, referenceDate: '01-01', trainingProofMonths: 12 };
    case 'voting':
      return { minAge: 16 };
    case 'federation':
      return { name: null, automaticMembership: false, reportedFields: [], ageGroups: [18, 27, 40, 60] };
    case 'links':
      return { statuteUrl: null, feeRulesUrl: null };
  }
}

export function validPeriod(draft: RuleDraft): boolean {
  return draft.validFrom >= RULE_SINCE_ALWAYS && (draft.validTo === null || draft.validTo >= draft.validFrom);
}
