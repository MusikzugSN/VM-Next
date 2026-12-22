import type { AgeLimits, MembershipModel } from '../member-settings/statute.schema';
import { addDays, addMonths, ageOn } from '../members/member-dates';

export const MEMBERSHIP_ROLES = ['adult', 'child', 'training'] as const;
export type MembershipRole = (typeof MEMBERSHIP_ROLES)[number];

export interface TrainingProof {
  readonly provedOn: string;
  readonly until: string;
}

export interface Occupancy {
  readonly adults: number;
  readonly children: number;
}

export type LimitBreach = 'adults' | 'children' | 'persons';

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function referenceIn(year: number, monthDay: string): string {
  const day = monthDay === '02-29' && !isLeapYear(year) ? '02-28' : monthDay;
  return `${String(year).padStart(4, '0')}-${day}`;
}

export function referenceDayFor(date: string, referenceDate: string): string {
  const year = Number(date.slice(0, 4));
  const candidate = referenceIn(year, referenceDate);
  return candidate <= date ? candidate : referenceIn(year - 1, referenceDate);
}

export function nextReferenceDay(date: string, referenceDate: string): string {
  const year = Number(date.slice(0, 4));
  const candidate = referenceIn(year, referenceDate);
  return candidate > date ? candidate : referenceIn(year + 1, referenceDate);
}

export function proofValidOn(proof: TrainingProof | null, date: string): boolean {
  return !!proof && proof.provedOn <= date && proof.until >= date;
}

export function roleOn(birthDate: string | null, referenceDay: string, limits: Pick<AgeLimits, 'childUntil' | 'trainingUntil'>, proof: TrainingProof | null): MembershipRole {
  if (!birthDate) return 'adult';
  const age = ageOn(birthDate, referenceDay);
  if (age < limits.childUntil) return 'child';
  if (age < limits.trainingUntil && proofValidOn(proof, referenceDay)) return 'training';
  return 'adult';
}

export function proofApplies(birthDate: string | null, referenceDay: string, limits: Pick<AgeLimits, 'childUntil' | 'trainingUntil'>, proof: TrainingProof | null): boolean {
  if (!birthDate || proof) return true;
  const age = ageOn(birthDate, referenceDay);
  return age >= limits.childUntil && age < limits.trainingUntil;
}

export function occupancyOf(roles: readonly MembershipRole[]): Occupancy {
  const adults = roles.filter((r) => r === 'adult').length;
  return { adults, children: roles.length - adults };
}

export function limitBreaches(model: Pick<MembershipModel, 'group'>, occupancy: Occupancy): LimitBreach[] {
  if (!model.group) return occupancy.adults + occupancy.children > 1 ? ['persons'] : [];
  const breaches: LimitBreach[] = [];
  if (occupancy.adults > model.group.maxAdults) breaches.push('adults');
  if (occupancy.children > model.group.maxChildren) breaches.push('children');
  return breaches;
}

export function outgrowsModel(model: Pick<MembershipModel, 'untilAge'>, birthDate: string | null, referenceDay: string): boolean {
  return model.untilAge !== null && birthDate !== null && ageOn(birthDate, referenceDay) >= model.untilAge;
}

export function suggestedProofUntil(provedOn: string, proofMonths: number): string {
  return addDays(addMonths(provedOn, proofMonths), -1);
}

export function yearEndActiveFrom(today: string, referenceDate: string, checkFrom: string): string {
  const lastDay = addDays(nextReferenceDay(today, referenceDate), -1);
  const year = Number(lastDay.slice(0, 4));
  const candidate = referenceIn(year, checkFrom);
  return candidate <= lastDay ? candidate : referenceIn(year - 1, checkFrom);
}
