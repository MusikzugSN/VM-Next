import type { Account } from '@vm-web/shared';

import { groupAccounts } from './account-groups';

const account = (name: string, ensemble: string, ofClub: boolean, balanceCents: number) => ({ name, ensemble: { id: ensemble, name: ensemble }, ofClub, balanceCents }) as Account;

describe('groupAccounts', () => {
  it('puts the club first and sums each group', () => {
    const groups = groupAccounts([account('Kasse', 'Jugend', false, -500), account('Giro', 'Verein', true, 1000), account('Bar', 'Verein', true, 200), account('Kasse A', 'Big Band', false, 0)]);
    expect(groups.map((group) => [group.name, group.sumCents, group.accounts.length])).toEqual([
      ['Verein', 1200, 2],
      ['Big Band', 0, 1],
      ['Jugend', -500, 1],
    ]);
  });
});
