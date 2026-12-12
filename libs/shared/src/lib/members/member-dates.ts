import type { NoticePeriod } from '../member-settings/statute.schema';

export const MINOR_AGE = 18;

function parts(date: string): [number, number, number] {
  const [year, month, day] = date.split('-').map(Number);
  return [year, month, day];
}

function format(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function addDays(date: string, days: number): string {
  const [year, month, day] = parts(date);
  const d = new Date(Date.UTC(year, month - 1, day + days));
  return format(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

export function addMonths(date: string, months: number): string {
  const [year, month, day] = parts(date);
  const index = year * 12 + (month - 1) + months;
  const targetYear = Math.floor(index / 12);
  const targetMonth = (index % 12) + 1;
  return format(targetYear, targetMonth, Math.min(day, daysInMonth(targetYear, targetMonth)));
}

export function ageOn(birthDate: string, date: string): number {
  const [by, bm, bd] = parts(birthDate);
  const [y, m, d] = parts(date);
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
}

export function isMinorOn(birthDate: string | null, date: string): boolean {
  return birthDate !== null && ageOn(birthDate, date) < MINOR_AGE;
}

export type BirthDateProblem = 'date_in_future' | 'after_entry_date';

export function birthDateProblem(birthDate: string | null, entryDate: string | null, today: string): BirthDateProblem | null {
  if (!birthDate) return null;
  if (birthDate > today) return 'date_in_future';
  return entryDate && birthDate > entryDate ? 'after_entry_date' : null;
}

export type NoticeDateProblem = 'date_in_future' | 'after_exit_date';

export function noticeDateProblem(noticeDate: string, exitDate: string, today: string): NoticeDateProblem | null {
  if (noticeDate > today) return 'date_in_future';
  return exitDate && noticeDate > exitDate ? 'after_exit_date' : null;
}

const PERIOD_MONTHS = {
  'any-day': 0,
  'month-end': 1,
  'quarter-end': 3,
  'half-year-end': 6,
  'year-end': 12,
} as const;

function periodEnd(date: string, until: NoticePeriod['until']): string {
  if (until === 'any-day') return date;
  const [year, month] = parts(date);
  const size = PERIOD_MONTHS[until];
  const lastMonth = Math.ceil(month / size) * size;
  return format(year, lastMonth, daysInMonth(year, lastMonth));
}

export function earliestExitDate(noticeDate: string, notice: NoticePeriod): string {
  const due = notice.unit === 'weeks' ? addDays(noticeDate, notice.amount * 7) : addMonths(noticeDate, notice.amount);
  return periodEnd(due, notice.until);
}
