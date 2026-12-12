import {
  isSingleRuleKind,
  versionsOf,
  RULE_GROUPS,
  RULE_KIND_GROUP,
  RULE_KINDS,
  RULE_SINCE_ALWAYS,
  ruleVersionAt,
  type RuleData,
  type RuleGroup,
  type RuleItem,
  type RuleKind,
  type RuleVersion,
} from '@vm-web/shared';

import { dayMonthInput, euroInput } from './rule-input';

export interface TextRef {
  key: string;
  params?: Record<string, unknown>;
}

export interface RuleRow {
  item: RuleItem;
  version: RuleVersion;
  name: TextRef;
  summary: TextRef[];
  next: { validFrom: string; summary: TextRef[] } | null;
  ended: string | null;
}

export interface RuleSection {
  kind: RuleKind;
  rows: RuleRow[];
}

export interface RuleGroupView {
  group: RuleGroup;
  sections: RuleSection[];
}

export function euro(cents: number): string {
  return `${euroInput(cents)} €`;
}

export function ruleName(kind: RuleKind, data: RuleData): TextRef {
  if (isSingleRuleKind(kind) || !('name' in data)) return { key: `members.rules.kinds.${kind}` };
  return { key: `members.rules.plain`, params: { text: data.name } };
}

export function ruleSummary(kind: RuleKind, data: RuleData): TextRef[] {
  switch (kind) {
    case 'model': {
      const m = data as RuleData<'model'>;
      const parts: TextRef[] = [];
      if (m.annualFeeCents === 0) parts.push({ key: `members.rules.summary.free` });
      else if (m.annualFeeCents !== null) parts.push({ key: m.feeIsMinimum ? `members.rules.summary.feeFrom` : `members.rules.summary.fee`, params: { fee: euro(m.annualFeeCents) } });
      if (m.group) parts.push({ key: 'members.statute.models.groupSummary', params: { adults: m.group.maxAdults, children: m.group.maxChildren } });
      if (m.untilAge !== null) parts.push({ key: 'members.statute.models.untilSummary', params: { age: m.untilAge } });
      return parts;
    }
    case 'status': {
      const s = data as RuleData<'status'>;
      return [...(s.countsAsActive ? [{ key: `members.rules.summary.active` }] : []), ...(s.canVote ? [{ key: `members.rules.summary.canVote` }] : [])];
    }
    case 'notice': {
      const n = data as RuleData<'notice'>;
      return [{ key: `members.rules.summary.notice.${n.unit}`, params: { amount: n.amount } }, { key: `members.rules.summary.until.${n.until}` }];
    }
    case 'age-limits': {
      const a = data as RuleData<'age-limits'>;
      return [{ key: `members.rules.summary.ageLimits`, params: { child: a.childUntil, training: a.trainingUntil, date: dayMonthInput(a.referenceDate) } }];
    }
    case 'voting':
      return [{ key: `members.rules.summary.voting`, params: { age: (data as RuleData<'voting'>).minAge } }];
    case 'federation': {
      const f = data as RuleData<'federation'>;
      return [
        f.name ? { key: `members.rules.plain`, params: { text: f.name } } : { key: `members.rules.summary.noFederation` },
        ...(f.automaticMembership ? [{ key: `members.rules.summary.automatic` }] : []),
      ];
    }
    case 'links': {
      const l = data as RuleData<'links'>;
      const count = [l.statuteUrl, l.feeRulesUrl].filter(Boolean).length;
      return [{ key: `members.rules.summary.links`, params: { count } }];
    }
    case 'honor-rule': {
      const h = data as RuleData<'honor-rule'>;
      return [{ key: `members.rules.summary.honor.${h.kind}` }, { key: `members.honors.awarders.${h.awardedBy}` }];
    }
    default:
      return [];
  }
}

function rowOf(item: RuleItem, date: string): RuleRow | null {
  const version = ruleVersionAt(versionsOf(item), date) ?? item.versions.find((v) => v.validFrom > date);
  if (!version) return null;
  const following = item.versions.find((v) => v.validFrom > version.validFrom && v.validFrom > date);
  const endsWithoutFollower = version.validTo !== null && (!following || following.validFrom !== nextDay(version.validTo));
  return {
    item,
    version,
    name: ruleName(item.kind, version.data),
    summary: ruleSummary(item.kind, version.data),
    next: following ? { validFrom: following.validFrom, summary: changedSummary(item.kind, version.data, following.data) } : null,
    ended: endsWithoutFollower ? version.validTo : null,
  };
}

function changedSummary(kind: RuleKind, before: RuleData, after: RuleData): TextRef[] {
  const old = new Set(ruleSummary(kind, before).map((t) => JSON.stringify(t)));
  const changed = ruleSummary(kind, after).filter((t) => !old.has(JSON.stringify(t)));
  return changed.length ? changed : [{ key: `members.rules.summary.changed` }];
}

export function nextDay(date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

export function previousDay(date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

export function isAlways(date: string): boolean {
  return date <= RULE_SINCE_ALWAYS;
}

export function groupRules(items: readonly RuleItem[], date: string): RuleGroupView[] {
  return RULE_GROUPS.map((group) => ({
    group,
    sections: RULE_KINDS.filter((kind) => RULE_KIND_GROUP[kind] === group)
      .map((kind) => ({
        kind,
        rows: items
          .filter((item) => item.kind === kind)
          .map((item) => rowOf(item, date))
          .filter((row): row is RuleRow => row !== null),
      }))
      .filter((section) => section.rows.length > 0),
  })).filter((g) => g.sections.length > 0);
}
