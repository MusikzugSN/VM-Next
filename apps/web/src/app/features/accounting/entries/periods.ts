import { monthEnd, monthStart } from '@vm-web/shared';

export interface PeriodYear {
  year: number;
  months: { id: string; start: string }[];
}

export function periodsSince(first: string, today: string): PeriodYear[] {
  const [firstYear, lastYear] = [first, today].map((date) => Number(date.slice(0, 4)));
  return Array.from({ length: lastYear - firstYear + 1 }, (_, index) => lastYear - index).map((year) => ({
    year,
    months: Array.from({ length: 12 }, (_, index) => monthStart(year, 12 - index))
      .filter((start) => start <= today && start.slice(0, 7) >= first.slice(0, 7))
      .map((start) => ({ id: start.slice(0, 7), start })),
  }));
}

export function periodRange(period: string | undefined): { from?: string; to?: string } {
  if (/^20\d{2}$/.test(period ?? '')) return { from: `${period}-01-01`, to: `${period}-12-31` };
  const match = /^(20\d{2})-(0[1-9]|1[0-2])$/.exec(period ?? '');
  if (!match) return {};
  const [year, month] = [Number(match[1]), Number(match[2])];
  return { from: monthStart(year, month), to: monthEnd(year, month) };
}
