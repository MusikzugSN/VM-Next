import type { ApproveClaimBody, CategoryDirection, EntrySplit, Sphere } from '@vm-web/shared';
import { ProblemException } from '../common/problem-details/problem.exception';

export interface ClaimToBook {
  waived: boolean;
  projectId: string | null;
  items: readonly { id: string; amountCents: number }[];
}

export type KnownCategories = ReadonlyMap<string, { direction: CategoryDirection; sphere: Sphere }>;

export function claimSplits(claim: ClaimToBook, body: Pick<ApproveClaimBody, 'categories' | 'donationCategoryId'>, known: KnownCategories): EntrySplit[] {
  const chosen = new Map(body.categories.map(({ itemId, categoryId }) => [itemId, categoryId]));
  const totals = new Map<string, number>();
  for (const item of claim.items) {
    const categoryId = chosen.get(item.id);
    if (!categoryId || known.get(categoryId)?.direction !== 'expense') throw invalid('/body/categories');
    totals.set(categoryId, (totals.get(categoryId) ?? 0) + item.amountCents);
  }
  const split = (categoryId: string, amountCents: number): EntrySplit => ({ amountCents, categoryId, sphere: known.get(categoryId)?.sphere ?? null, vatRate: 0, areaId: null, projectId: claim.projectId });
  const expenses = [...totals].map(([categoryId, cents]) => split(categoryId, -cents));
  if (!claim.waived) return expenses;
  const donation = body.donationCategoryId;
  if (!donation || known.get(donation)?.direction !== 'income') throw invalid('/body/donationCategoryId');
  return [...expenses, split(donation, claim.items.reduce((sum, item) => sum + item.amountCents, 0))];
}

const invalid = (path: string) => ProblemException.validation([{ path, code: 'invalid_value' }]);
