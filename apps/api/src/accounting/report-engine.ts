import { SPHERES, type CategoryDirection, type Sphere } from '@vm-web/shared';

export interface ReportFigure {
  year: number;
  category: string | null;
  direction: CategoryDirection;
  sphere: Sphere | null;
  areaId: string | null;
  projectId: string | null;
  cents: number;
}

export interface Result {
  incomeCents: number;
  expenseCents: number;
  resultCents: number;
}

export function resultOf(figures: readonly ReportFigure[]): Result {
  const sum = (direction: CategoryDirection) => figures.filter((figure) => figure.direction === direction).reduce((total, figure) => total + figure.cents, 0);
  const incomeCents = sum('income');
  const expenses = sum('expense');
  return { incomeCents, expenseCents: expenses === 0 ? 0 : -expenses, resultCents: incomeCents + expenses };
}

function byCategory(figures: readonly ReportFigure[]): { name: string; amountCents: number }[] {
  const sums = new Map<string, number>();
  for (const figure of figures) if (figure.category) sums.set(figure.category, (sums.get(figure.category) ?? 0) + figure.cents);
  return [...sums].map(([name, amountCents]) => ({ name, amountCents })).sort((a, b) => b.amountCents - a.amountCents || a.name.localeCompare(b.name, 'de'));
}

export function sphereResults(all: readonly ReportFigure[], year: number) {
  const current = all.filter((figure) => figure.year === year);
  const previous = all.filter((figure) => figure.year === year - 1);
  const spheres = [...SPHERES, null].map((sphere) => {
    const figures = current.filter((figure) => figure.sphere === sphere);
    return { sphere, ...resultOf(figures), previousCents: resultOf(previous.filter((figure) => figure.sphere === sphere)).resultCents, categories: byCategory(figures), used: figures.length > 0 };
  });
  return {
    spheres: spheres.filter((row) => row.sphere || row.used || row.previousCents).map(({ sphere, incomeCents, expenseCents, resultCents, previousCents, categories }) => ({ sphere, incomeCents, expenseCents, resultCents, previousCents, categories })),
    total: { ...resultOf(current), previousCents: resultOf(previous).resultCents },
  };
}

export function assetRow(account: { openingCents: number; openingOn: string }, changes: readonly { date: string; amountCents: number }[], year: number): { startCents: number; endCents: number } {
  const until = (date: string, inclusive: boolean) => changes.filter((change) => (inclusive ? change.date <= date : change.date < date)).reduce((sum, change) => sum + change.amountCents, 0);
  if (account.openingOn > `${year}-12-31`) return { startCents: 0, endCents: 0 };
  return { startCents: account.openingCents + until(`${year}-01-01`, false), endCents: account.openingCents + until(`${year}-12-31`, true) };
}
