import { entryProblems, isTaxableSphere, splitSum, type EntryDetailsResponse, type EntryProblem, type EntrySplit, type Sphere, type UpdateEntryBody, type VatRate } from '@vm-web/shared';

import { amountText, centsOf, directionOf, signOf, type Direction } from '../ui/amount';

export interface SplitDraft {
  key: number;
  amount: string;
  categoryId: string;
  sphere: Sphere | '';
  vatRate: VatRate;
  areaId: string;
  projectId: string;
}

export interface EntryDraftState {
  direction: Direction;
  accountId: string;
  counterAccountId: string;
  bookedOn: string;
  amount: string;
  text: string;
  contact: string;
  splits: SplitDraft[];
}

export type EntrySource = Pick<EntryDetailsResponse, 'kind' | 'accountId' | 'counterAccountId' | 'bookedOn' | 'amountCents' | 'text' | 'contact' | 'splits'>;

export const EMPTY_DRAFT: EntryDraftState = { direction: 'expense', accountId: '', counterAccountId: '', bookedOn: '', amount: '', text: '', contact: '', splits: [] };

export const emptySplit = (key: number, amount = ''): SplitDraft => ({ key, amount, categoryId: '', sphere: '', vatRate: 0, areaId: '', projectId: '' });

const signed = (cents: number, sign: 1 | -1): number => (cents === 0 ? 0 : cents * sign);

export function draftOf(entry: EntrySource): EntryDraftState {
  const transfer = entry.kind === 'transfer';
  const direction = transfer ? 'expense' : directionOf(entry.amountCents);
  const sign = signOf(direction);
  const amount = entry.amountCents === 0 && entry.splits.length ? '0,00' : amountText(signed(entry.amountCents, sign));
  const splits = entry.splits.map((split, key) => ({
    key,
    amount: amountText(signed(split.amountCents, sign)),
    categoryId: split.categoryId ?? '',
    sphere: split.sphere ?? ('' as const),
    vatRate: split.vatRate,
    areaId: split.areaId ?? '',
    projectId: split.projectId ?? '',
  }));
  return {
    direction,
    accountId: entry.accountId,
    counterAccountId: entry.counterAccountId ?? '',
    bookedOn: entry.bookedOn,
    amount,
    text: entry.text,
    contact: entry.contact ?? '',
    splits: transfer || splits.length ? splits : [emptySplit(0, amount)],
  };
}

export function bodyOf(draft: EntryDraftState): UpdateEntryBody | null {
  const sign = signOf(draft.direction);
  const amountCents = centsOf(draft.amount);
  if (amountCents === null || amountCents < 0 || !draft.bookedOn || !draft.accountId) return null;
  const splits: EntrySplit[] = [];
  for (const split of draft.splits) {
    const cents = centsOf(split.amount);
    if (cents === null) return null;
    splits.push({ amountCents: signed(cents, sign), categoryId: split.categoryId || null, sphere: split.sphere || null, vatRate: split.vatRate, areaId: split.areaId || null, projectId: split.projectId || null });
  }
  return {
    accountId: draft.accountId,
    counterAccountId: draft.counterAccountId || null,
    bookedOn: draft.bookedOn,
    amountCents: signed(amountCents, sign),
    text: draft.text.trim(),
    contact: draft.contact.trim() || null,
    splits,
  };
}

export function draftErrors(draft: EntryDraftState): Record<string, string> {
  const amount = centsOf(draft.amount);
  const errors: Record<string, string> = {};
  if (amount === null || amount < 0) errors['amountCents'] = 'format';
  if (!draft.bookedOn) errors['bookedOn'] = 'required';
  draft.splits.forEach((split, index) => {
    if (draft.splits.length > 1 && centsOf(split.amount) === null) errors[`splits/${index}/amountCents`] = 'format';
  });
  return errors;
}

export function withAmount(draft: EntryDraftState, amount: string): EntryDraftState {
  return { ...draft, amount, splits: draft.splits.length === 1 ? [{ ...draft.splits[0], amount }] : draft.splits };
}

export function restCents(draft: EntryDraftState): number {
  return (centsOf(draft.amount) ?? 0) - splitSum(draft.splits.map((split) => ({ amountCents: centsOf(split.amount) ?? 0 })));
}

export function withSplitAdded(draft: EntryDraftState): EntryDraftState {
  const key = Math.max(-1, ...draft.splits.map((split) => split.key)) + 1;
  return { ...draft, splits: [...draft.splits, emptySplit(key, draft.splits.length ? amountText(restCents(draft)) : draft.amount)] };
}

export function withSplitRemoved(draft: EntryDraftState, key: number): EntryDraftState {
  const splits = draft.splits.filter((split) => split.key !== key);
  return { ...draft, splits: splits.length === 1 ? [{ ...splits[0], amount: draft.amount }] : splits };
}

export function withSplit(draft: EntryDraftState, key: number, change: Partial<SplitDraft>): EntryDraftState {
  return { ...draft, splits: draft.splits.map((split) => (split.key === key ? taxed({ ...split, ...change }) : split)) };
}

const taxed = (split: SplitDraft): SplitDraft => (split.sphere && isTaxableSphere(split.sphere) ? split : { ...split, vatRate: 0 });

export function problemsOf(kind: EntrySource['kind'], draft: EntryDraftState): EntryProblem[] {
  const body = bodyOf(draft);
  return body ? entryProblems({ kind, ...body }) : ['amount'];
}
