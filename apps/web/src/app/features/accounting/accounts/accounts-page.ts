import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon } from '@ng-icons/core';
import { accountHistoryResponseSchema, accountsResponseSchema, APP_QUERY, APP_ROUTES, apiUrl, type Account } from '@vm-web/shared';
import { VmBadge, VmButton, VmCard, VmDialogImports, VmIconButton, VmTable } from '@vm-web/ui';

import { ActionRunner } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { SectionProblem } from '../../../shared/ui/section-problem';
import { EuroPipe } from '../ui/euro.pipe';
import { AccountDialog } from './account-dialog';
import { groupAccounts } from './account-groups';
import { BalanceChart } from './balance-chart';

@Component({
  selector: 'vm-accounts-page',
  imports: [DatePipe, RouterLink, TranslocoPipe, NgIcon, VmBadge, VmButton, VmCard, VmDialogImports, VmIconButton, VmTable, SectionProblem, EuroPipe, AccountDialog, BalanceChart],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './accounts-page.html',
})
export class AccountsPage {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);

  protected readonly entriesPath = APP_ROUTES.accounting.entries;
  protected readonly accounts = rxResource({ stream: () => this.api.get(apiUrl('accounting', 'accounts'), accountsResponseSchema) });
  protected readonly ensembles = computed(() => (this.accounts.hasValue() ? this.accounts.value().ensembles : []));
  protected readonly groups = computed(() => (this.accounts.hasValue() ? groupAccounts(this.accounts.value().items.filter((account) => !account.archived)) : []));
  protected readonly archived = computed(() => (this.accounts.hasValue() ? this.accounts.value().items.filter((account) => account.archived) : []));
  protected readonly editing = signal(false);
  protected readonly current = signal<Account | null>(null);
  protected readonly showingHistory = signal(false);
  protected readonly history = rxResource({
    params: () => (this.showingHistory() ? this.current()?.id : undefined),
    stream: ({ params }) => this.api.get(apiUrl('accounting', 'accountHistory', { accountId: params }), accountHistoryResponseSchema),
  });

  protected entriesQuery(account: Account): Record<string, string> {
    return { [APP_QUERY.account]: account.id };
  }

  protected edit(account: Account | null): void {
    this.current.set(account);
    this.editing.set(true);
  }

  protected showHistory(account: Account): void {
    this.current.set(account);
    this.showingHistory.set(true);
  }

  protected async setArchived(account: Account, archived: boolean): Promise<void> {
    const done = await this.actions.runOnce(() => this.api.postVoid(apiUrl('accounting', archived ? 'archiveAccount' : 'restoreAccount', { accountId: account.id })), {
      success: { key: archived ? 'accounting.accounts.archiveDone' : 'accounting.accounts.restoreDone', params: { name: account.name }, undo: () => void this.setArchived(account, !archived) },
    });
    if (done) this.accounts.reload();
  }
}
