import type { Account } from '@vm-web/shared';

export interface AccountGroup {
  id: string;
  name: string;
  sumCents: number;
  accounts: Account[];
}

export function groupAccounts(accounts: readonly Account[]): AccountGroup[] {
  const groups = new Map<string, AccountGroup & { ofClub: boolean }>();
  for (const account of accounts) {
    const group = groups.get(account.ensemble.id) ?? { ...account.ensemble, ofClub: account.ofClub, sumCents: 0, accounts: [] };
    group.accounts.push(account);
    group.sumCents += account.balanceCents;
    groups.set(account.ensemble.id, group);
  }
  return [...groups.values()].sort((a, b) => Number(b.ofClub) - Number(a.ofClub) || a.name.localeCompare(b.name, 'de')).map(({ id, name, sumCents, accounts: items }) => ({ id, name, sumCents, accounts: items }));
}
