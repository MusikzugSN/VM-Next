import { Inject, Injectable } from '@nestjs/common';
import type { AccessUser } from '../access/access.repository';
import type { AccessContext } from '../access/access-context';
import { ProblemException } from '../common/problem-details/problem.exception';
import { todayIn } from '../common/time/today';
import { AppConfig } from '../config/app-config.service';
import { accountScope, hasAccounting, mayBookIn } from './accounting-scope';
import { AccountsRepository, type AccountRow } from './accounts.repository';
import type { VisibleAccounts } from './entries.repository';
import type { Booking } from './posting.repository';
import type { ReceiptScope } from './receipts.repository';

export interface Visibility {
  accounts: AccountRow[];
  visible: VisibleAccounts;
  complete: boolean;
}

@Injectable()
export class AccountingAccessService {
  constructor(
    @Inject(AccountsRepository) private readonly accounts: AccountsRepository,
    @Inject(AppConfig) private readonly config: AppConfig,
  ) {}

  today(): string {
    return todayIn(this.config.get('APP_TIMEZONE'));
  }

  booking(access: AccessContext, user: AccessUser): Booking {
    return { actor: { id: user.id, name: user.name }, today: this.today(), mayBook: mayBookIn(access) };
  }

  async fileScope(access: AccessContext): Promise<ReceiptScope> {
    return hasAccounting(access) ? this.receiptScope(access) : { userId: access.userId, accounts: [], ensembleIds: [] };
  }

  async visibility(access: AccessContext, ensembleId?: string): Promise<Visibility> {
    if (!hasAccounting(access)) throw ProblemException.forbidden();
    const scope = accountScope(access);
    const all = await this.accounts.list(scope);
    const accounts = ensembleId ? all.filter((account) => account.ensembleId === ensembleId) : all;
    const complete = scope === 'all' || (await this.accounts.usedEnsembleIds()).every((id) => scope.includes(id));
    return { accounts, visible: scope === 'all' && !ensembleId ? 'all' : accounts.map((account) => account.id), complete };
  }

  async receiptScope(access: AccessContext): Promise<ReceiptScope> {
    const { visible } = await this.visibility(access);
    return { userId: access.userId, accounts: visible, ensembleIds: accountScope(access) };
  }
}
