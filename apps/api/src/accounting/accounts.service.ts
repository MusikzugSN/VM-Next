import { Inject, Injectable } from '@nestjs/common';
import { dailyBalances, negativeSince, type Account, type AccountHistoryResponse, type AccountsResponse, type SaveAccountBody } from '@vm-web/shared';
import type { AccessContext } from '../access/access-context';
import { ProblemException } from '../common/problem-details/problem.exception';
import { AccountingAccessService } from './accounting-access.service';
import { AccountsRepository, type AccountChange, type AccountRow } from './accounts.repository';

@Injectable()
export class AccountsService {
  constructor(
    @Inject(AccountsRepository) private readonly repo: AccountsRepository,
    @Inject(AccountingAccessService) private readonly accounting: AccountingAccessService,
  ) {}

  async list(access: AccessContext): Promise<AccountsResponse> {
    const { accounts } = await this.accounting.visibility(access);
    return { items: await this.describe(access, accounts), ensembles: this.bookableEnsembles(access), closedThrough: await this.repo.closedThrough() };
  }

  async describe(access: AccessContext, accounts: readonly AccountRow[]): Promise<Account[]> {
    const changes = await this.repo.changes(accounts.map((account) => account.id));
    return accounts.map((account) => toAccount(access, account, changes.filter((change) => change.accountId === account.id)));
  }

  async history(access: AccessContext, accountId: string): Promise<AccountHistoryResponse> {
    const account = (await this.accounting.visibility(access)).accounts.find((candidate) => candidate.id === accountId);
    if (!account) throw ProblemException.notFound();
    const balances = dailyBalances(account.openingCents, await this.repo.changes([accountId]));
    const start = { date: account.openingOn, balanceCents: account.openingCents };
    return { items: balances[0]?.date === account.openingOn ? balances : [start, ...balances] };
  }

  async create(body: SaveAccountBody): Promise<void> {
    await this.repo.create(withoutCashIban(body));
  }

  async update(access: AccessContext, accountId: string, body: SaveAccountBody): Promise<void> {
    if (!access.has('accounting.book', body.ensembleId)) throw ProblemException.notFound('Unknown ensemble');
    await this.repo.update(accountId, withoutCashIban(body));
  }

  archive(accountId: string): Promise<void> {
    return this.repo.archive(accountId);
  }

  restore(accountId: string): Promise<void> {
    return this.repo.restore(accountId);
  }

  private bookableEnsembles(access: AccessContext) {
    return namedEnsembles(access, access.ensemblesWith('accounting.book'));
  }
}

const withoutCashIban = (body: SaveAccountBody): SaveAccountBody => (body.type === 'cash' ? { ...body, iban: null } : body);

export const namedEnsembles = (access: AccessContext, ids: readonly string[]) =>
  ids.map((id) => ({ id, name: access.ensembleName(id) ?? '' })).sort((a, b) => a.name.localeCompare(b.name, 'de'));

function toAccount(access: AccessContext, account: AccountRow, changes: readonly AccountChange[]): Account {
  const { ensembleId, ensembleName, ...row } = account;
  return {
    ...row,
    ensemble: { id: ensembleId, name: ensembleName },
    balanceCents: account.openingCents + changes.reduce((sum, change) => sum + change.amountCents, 0),
    negativeSince: negativeSince(account.openingOn, account.openingCents, changes),
    canBook: access.has('accounting.book', ensembleId),
  };
}
