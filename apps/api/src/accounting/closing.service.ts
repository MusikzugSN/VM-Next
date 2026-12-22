import { Inject, Injectable } from '@nestjs/common';
import { monthEnd, type ClosingResponse } from '@vm-web/shared';
import type { AccessContext } from '../access/access-context';
import type { AccessUser } from '../access/access.repository';
import { AccountingAccessService } from './accounting-access.service';
import { AccountsRepository, type AccountRow } from './accounts.repository';
import { ClosingRepository, type MonthRef } from './closing.repository';

const MONTHS = Array.from({ length: 12 }, (_, index) => index + 1);

@Injectable()
export class ClosingService {
  constructor(
    @Inject(ClosingRepository) private readonly repo: ClosingRepository,
    @Inject(AccountsRepository) private readonly accounts: AccountsRepository,
    @Inject(AccountingAccessService) private readonly accounting: AccountingAccessService,
  ) {}

  async years(): Promise<number[]> {
    const current = Number(this.accounting.today().slice(0, 4));
    const first = Math.min((await this.repo.firstMonth())?.year ?? current, current);
    return Array.from({ length: current - first + 1 }, (_, index) => current - index);
  }

  async overview(access: AccessContext, year: number): Promise<ClosingResponse> {
    const [years, first, next, closed, counts, closedYears, chain, accounts] = await Promise.all([
      this.years(),
      this.repo.firstMonth(),
      this.repo.nextToClose(),
      this.repo.closedMonths(year),
      this.repo.entryCounts(year),
      this.repo.closedYears(),
      this.repo.verifyChain(),
      this.accounts.list('all'),
    ]);
    const unused = (month: number) => !first || year * 12 + month < first.year * 12 + first.month;
    const yearClosed = closedYears.includes(year);
    const earlierClosed = !first || years.filter((candidate) => candidate < year).every((candidate) => closedYears.includes(candidate));
    return {
      year,
      years,
      months: MONTHS.map((month) => ({ month, status: closed.includes(month) ? 'closed' : unused(month) ? 'unused' : 'open', entryCount: counts.get(month) ?? 0 })),
      next: next && (await this.checklist(next, accounts)),
      yearClosed,
      canCloseYear: !yearClosed && closed.includes(12) && earlierClosed,
      openings: closed.includes(12) ? await this.balancesAt(accounts, monthEnd(year, 12)) : [],
      chain,
      canClose: access.has('accounting.close'),
    };
  }

  closeMonth(user: AccessUser, month: MonthRef): Promise<void> {
    return this.repo.closeMonth(month, this.accounting.today(), user);
  }

  closeYear(user: AccessUser, year: number): Promise<void> {
    return this.repo.closeYear(year, user);
  }

  private async checklist(next: MonthRef, accounts: readonly AccountRow[]): Promise<NonNullable<ClosingResponse['next']>> {
    const figures = await this.repo.monthFigures(next);
    const balances = await this.balancesAt(accounts, monthEnd(next.year, next.month));
    return { ...next, ...figures, blockers: this.repo.blockers(next, next, figures.drafts, this.accounting.today()), negativeAccounts: balances.filter((account) => account.balanceCents < 0) };
  }

  private async balancesAt(accounts: readonly AccountRow[], date: string): Promise<ClosingResponse['openings']> {
    const open = accounts.filter((account) => account.openingOn <= date);
    const changes = await this.accounts.changes(open.map((account) => account.id));
    return open.map((account) => ({
      id: account.id,
      name: account.name,
      balanceCents: account.openingCents + changes.filter((change) => change.accountId === account.id && change.date <= date).reduce((sum, change) => sum + change.amountCents, 0),
    }));
  }
}
