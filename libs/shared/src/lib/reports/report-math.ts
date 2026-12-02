import { ageOn } from '../members/member-dates';

export interface AgeGroup {
  min: number;
  max: number | null;
}

export const AGE_STRUCTURE_LIMITS = [15, 25, 35, 45, 55, 65] as const;

export function ageGroupsFrom(upperLimits: readonly number[]): AgeGroup[] {
  const groups: AgeGroup[] = [];
  let min = 0;
  for (const limit of upperLimits) {
    groups.push({ min, max: limit });
    min = limit + 1;
  }
  groups.push({ min, max: null });
  return groups;
}

export function ageGroupIndex(groups: readonly AgeGroup[], age: number): number {
  const index = groups.findIndex((g) => age >= g.min && (g.max === null || age <= g.max));
  return index === -1 ? groups.length - 1 : index;
}

export function isRoundBirthday(age: number): boolean {
  return age >= 10 && (age % 10 === 0 || (age >= 65 && age % 5 === 0));
}

export function isRoundAnniversary(years: number): boolean {
  return years >= 10 && (years % 10 === 0 || years === 25);
}

export function dayInYear(date: string, year: number): string {
  const monthDay = date.slice(5);
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  return `${String(year).padStart(4, '0')}-${monthDay === '02-29' && !leap ? '02-28' : monthDay}`;
}

export function yearsReached(since: string, year: number): number {
  return ageOn(since, dayInYear(since, year));
}

export function averageAge(ages: readonly number[]): number | null {
  if (!ages.length) return null;
  return Math.round((ages.reduce((a, b) => a + b, 0) / ages.length) * 10) / 10;
}
