import type { AccessContext } from '../access/access-context';

export type AccountScope = 'all' | readonly string[];

export interface Actor {
  id: string;
  name: string;
}

export type MayBook = (ensembleId: string) => boolean;

export const hasAccounting = (access: AccessContext): boolean => [...access.anyEnsemble].some((permission) => permission.startsWith('accounting.'));

export const accountScope = (access: AccessContext): AccountScope =>
  access.has('accounting.audit') || access.has('accounting.close') ? 'all' : access.ensemblesWith('accounting.view');

export const mayBookIn =
  (access: AccessContext): MayBook =>
  (ensembleId) =>
    access.has('accounting.book', ensembleId);

export const inScope = (scope: AccountScope, ensembleId: string): boolean => scope === 'all' || scope.includes(ensembleId);
