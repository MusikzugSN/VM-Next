import { isValidIban, type ClaimItemBody, type ClaimOptionsResponse, type CreateClaimMeta } from '@vm-web/shared';

import { centsOf } from '../ui/amount';

export interface ClaimItemDraft {
  key: number;
  kind: ClaimItemBody['kind'];
  text: string;
  spentOn: string;
  amount: string;
  km: string;
  reason: string;
  file: File | null;
}

export interface ClaimDraft {
  title: string;
  projectId: string;
  ensembleId: string;
  iban: string;
  waived: boolean;
  items: readonly ClaimItemDraft[];
}

export const EMPTY_CLAIM: ClaimDraft = { title: '', projectId: '', ensembleId: '', iban: '', waived: false, items: [] };

const kilometres = (km: string): number => (/^\d{1,4}$/.test(km.trim()) ? Number(km) : 0);

const compactIban = (iban: string): string => iban.replace(/\s/g, '').toUpperCase();

export const ibanText = (iban: string): string => compactIban(iban).replace(/(.{4})(?=.)/g, '$1 ');

export const ibanFits = (iban: string): boolean => isValidIban(compactIban(iban));

export function itemCents(item: Pick<ClaimItemDraft, 'kind' | 'amount' | 'km'>, rateCents: number): number {
  return item.kind === 'travel' ? kilometres(item.km) * rateCents : Math.max(0, centsOf(item.amount) ?? 0);
}

export const totalCents = (items: readonly ClaimItemDraft[], rateCents: number): number => items.reduce((sum, item) => sum + itemCents(item, rateCents), 0);

export function isComplete(item: ClaimItemDraft, rateCents: number, today: string): boolean {
  return !!item.text.trim() && !!item.spentOn && item.spentOn <= today && itemCents(item, rateCents) > 0 && (item.kind !== 'missing' || !!item.reason.trim());
}

export function paidBy(draft: Pick<ClaimDraft, 'projectId' | 'ensembleId'>, options: Pick<ClaimOptionsResponse, 'ensembles' | 'projects'>): string {
  const project = options.projects.find((candidate) => candidate.id === draft.projectId);
  if (project?.ensemble) return project.ensemble.id;
  return options.ensembles.length === 1 ? options.ensembles[0].id : draft.ensembleId;
}

export function withItem(draft: ClaimDraft, item: ClaimItemDraft): ClaimDraft {
  const known = draft.items.some((candidate) => candidate.key === item.key);
  return { ...draft, items: known ? draft.items.map((candidate) => (candidate.key === item.key ? item : candidate)) : [...draft.items, item] };
}

export const nextKey = (items: readonly ClaimItemDraft[]): number => Math.max(-1, ...items.map((item) => item.key)) + 1;

export function metaOf(draft: ClaimDraft, options: Pick<ClaimOptionsResponse, 'ensembles' | 'projects'>): CreateClaimMeta | null {
  const ensembleId = paidBy(draft, options);
  if (!draft.title.trim() || !ensembleId || !draft.items.length || (!draft.waived && !ibanFits(draft.iban))) return null;
  return {
    title: draft.title.trim(),
    ensembleId,
    projectId: draft.projectId || null,
    iban: draft.waived ? null : compactIban(draft.iban),
    waived: draft.waived,
    items: draft.items.map(({ kind, text, spentOn, amount, km, reason }): ClaimItemBody => {
      const shared = { text: text.trim(), spentOn };
      if (kind === 'travel') return { kind, ...shared, km: kilometres(km) };
      const amountCents = centsOf(amount) ?? 0;
      return kind === 'missing' ? { kind, ...shared, amountCents, reason: reason.trim() } : { kind, ...shared, amountCents };
    }),
  };
}

export const filesOf = (items: readonly ClaimItemDraft[]): File[] => items.flatMap((item) => (item.kind === 'receipt' && item.file ? [item.file] : []));

export function problemsByItem(items: readonly ClaimItemDraft[], fileProblems: Record<string, string>): Record<number, string> {
  const withFile = items.filter((item) => item.kind === 'receipt');
  return Object.fromEntries(Object.entries(fileProblems).flatMap(([index, code]) => (withFile[Number(index)] ? [[withFile[Number(index)].key, code]] : [])));
}
