import { addDays } from '../members/member-dates';
import type { HonorCondition, HonorRule } from './honor-rules.schema';

export interface Period {
  readonly from: string;
  readonly to: string | null;
}

export interface OfficePeriod extends Period {
  readonly name: string;
}

export interface HonorFacts {
  readonly birthDate: string | null;
  readonly activePeriods: readonly Period[];
  readonly memberPeriods: readonly Period[];
  readonly offices: readonly OfficePeriod[];
  readonly qualifications: readonly { typeId: string; acquiredOn: string }[];
  readonly honors: readonly { ruleKey: string | null; awardedOn: string }[];
}

export interface ConditionResult {
  readonly condition: HonorCondition;
  readonly reachedOn: string | null;
}

export interface RuleResult {
  readonly reachedOn: string | null;
  readonly conditions: readonly ConditionResult[];
}

export function addYears(date: string, years: number): string {
  const year = Number(date.slice(0, 4)) + years;
  const monthDay = date.slice(5);
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  return `${String(year).padStart(4, '0')}-${monthDay === '02-29' && !leap ? '02-28' : monthDay}`;
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

export function mergePeriods(periods: readonly Period[]): Period[] {
  const sorted = [...periods].filter((p) => p.to === null || p.to >= p.from).sort((a, b) => a.from.localeCompare(b.from));
  const merged: Period[] = [];
  for (const period of sorted) {
    const last = merged.at(-1);
    if (last && (last.to === null || addDays(last.to, 1) >= period.from)) {
      merged[merged.length - 1] = { from: last.from, to: last.to === null || period.to === null ? null : last.to > period.to ? last.to : period.to };
    } else {
      merged.push(period);
    }
  }
  return merged;
}

export function yearsReachedOn(periods: readonly Period[], years: number): string | null {
  const merged = mergePeriods(periods);
  if (merged.length === 0) return null;
  if (years <= 0) return merged[0].from;
  let gapDays = 0;
  for (let i = 0; i < merged.length; i++) {
    const candidate = addDays(addYears(merged[0].from, years), gapDays);
    const period = merged[i];
    if (period.to === null || candidate <= addDays(period.to, 1)) return candidate;
    const next = merged[i + 1];
    if (!next) return null;
    gapDays += daysBetween(period.to, next.from) - 1;
  }
  return null;
}

function earliest(dates: readonly string[]): string | null {
  return dates.length ? [...dates].sort()[0] : null;
}

export function conditionReachedOn(condition: HonorCondition, facts: HonorFacts): string | null {
  switch (condition.type) {
    case 'active-years':
      return yearsReachedOn(facts.activePeriods, condition.years);
    case 'member-years':
      return yearsReachedOn(facts.memberPeriods, condition.years);
    case 'office-years': {
      const offices = condition.offices.length ? facts.offices.filter((o) => condition.offices.some((name) => name.toLocaleLowerCase('de') === o.name.toLocaleLowerCase('de'))) : facts.offices;
      return yearsReachedOn(offices, condition.years);
    }
    case 'age':
      return facts.birthDate ? addYears(facts.birthDate, condition.years) : null;
    case 'qualification':
      return earliest(facts.qualifications.filter((q) => q.typeId === condition.typeId).map((q) => q.acquiredOn));
    case 'honor':
      return earliest(facts.honors.filter((h) => h.ruleKey === condition.ruleKey).map((h) => h.awardedOn));
  }
}

export function ruleReachedOn(rule: Pick<HonorRule, 'combinator' | 'conditions'>, facts: HonorFacts): RuleResult {
  const conditions = rule.conditions.map((condition) => ({ condition, reachedOn: conditionReachedOn(condition, facts) }));
  const dates = conditions.map((c) => c.reachedOn);
  if (rule.combinator === 'any') return { conditions, reachedOn: earliest(dates.filter((d): d is string => d !== null)) };
  if (dates.some((d) => d === null)) return { conditions, reachedOn: null };
  return { conditions, reachedOn: [...(dates as string[])].sort().at(-1) ?? null };
}

export function yearOf(date: string): number {
  return Number(date.slice(0, 4));
}

