export const SPHERES = ['ideal', 'assets', 'purpose', 'business'] as const;
export type Sphere = (typeof SPHERES)[number];

export const VAT_RATES = [0, 7, 19] as const;
export type VatRate = (typeof VAT_RATES)[number];

export const ENTRY_KINDS = ['booking', 'transfer', 'reversal'] as const;
export type EntryKind = (typeof ENTRY_KINDS)[number];

export const ENTRY_PROBLEMS = ['amount', 'text', 'counter-account', 'category', 'sum'] as const;
export type EntryProblem = (typeof ENTRY_PROBLEMS)[number];

export interface EntryDraft {
  kind: EntryKind;
  amountCents: number;
  text: string;
  counterAccountId: string | null;
  splits: readonly { amountCents: number; categoryId: string | null; sphere: Sphere | null }[];
}

export const splitSum = (splits: readonly { amountCents: number }[]): number => splits.reduce((sum, split) => sum + split.amountCents, 0);

export function entryProblems(entry: EntryDraft): EntryProblem[] {
  const problems: EntryProblem[] = [];
  if (entry.amountCents === 0 && !entry.splits.some((split) => split.amountCents !== 0)) problems.push('amount');
  if (!entry.text.trim()) problems.push('text');
  if (entry.kind === 'transfer') {
    if (!entry.counterAccountId) problems.push('counter-account');
    return problems;
  }
  if (!entry.splits.length || entry.splits.some((split) => !split.categoryId || !split.sphere)) problems.push('category');
  if (splitSum(entry.splits) !== entry.amountCents) problems.push('sum');
  return problems;
}

export const vatCents = (grossCents: number, rate: number): number => {
  const vat = Math.round((Math.abs(grossCents) * rate) / (100 + rate));
  return vat === 0 ? 0 : Math.sign(grossCents) * vat;
};

export const isTaxableSphere = (sphere: Sphere): boolean => sphere === 'purpose' || sphere === 'business';

export function parseEuro(text: string): number | null {
  const compact = text.replace(/[\s€]/g, '').replace(/[−–]/g, '-');
  const match = /^([+-]?)(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/.exec(compact);
  if (!match) return null;
  const cents = Number(match[2].replace(/\./g, '')) * 100 + Number((match[3] ?? '').padEnd(2, '0'));
  return match[1] === '-' && cents ? -cents : cents;
}

export function euroInput(cents: number): string {
  const [whole, fraction] = (Math.abs(cents) / 100).toFixed(2).split('.');
  return `${cents < 0 ? '−' : ''}${whole.replace(/\B(?=(\d{3})+$)/g, '.')},${fraction}`;
}

export const formatEuro = (cents: number): string => `${euroInput(cents)} €`;

export interface DailyChange {
  date: string;
  amountCents: number;
}

export function dailyBalances(openingCents: number, changes: readonly DailyChange[]): { date: string; balanceCents: number }[] {
  const byDate = new Map<string, number>();
  for (const change of changes) byDate.set(change.date, (byDate.get(change.date) ?? 0) + change.amountCents);
  let balanceCents = openingCents;
  return [...byDate].sort(([a], [b]) => a.localeCompare(b)).map(([date, amount]) => ({ date, balanceCents: (balanceCents += amount) }));
}

export function negativeSince(openingOn: string, openingCents: number, changes: readonly DailyChange[]): string | null {
  let since = openingCents < 0 ? openingOn : null;
  for (const { date, balanceCents } of dailyBalances(openingCents, changes)) since = balanceCents < 0 ? (since ?? date) : null;
  return since;
}

export const monthEnd = (year: number, month: number): string => new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);

export const monthStart = (year: number, month: number): string => `${year}-${String(month).padStart(2, '0')}-01`;

export const nextMonth = ({ year, month }: { year: number; month: number }): { year: number; month: number } => (month === 12 ? { year: year + 1, month: 1 } : { year, month: month + 1 });
