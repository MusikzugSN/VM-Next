import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon } from '@ng-icons/core';
import { APP_ROUTES, apiUrl, appPath, cashAuditResponseSchema, type CashAuditResponse } from '@vm-web/shared';
import { VmBadge, VmButton, VmCard, VmIconButton, VmTable } from '@vm-web/ui';

import { ActionRunner, ConfirmService } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { withQuery } from '../../../core/api/urls';
import { SessionStore } from '../../../core/auth/session.store';
import { DownloadMenu, type DownloadOption } from '../../../shared/ui/download-menu';
import { valueOr } from '../../../core/util/resource-value';
import { SectionProblem } from '../../../shared/ui/section-problem';
import { EuroPipe } from '../ui/euro.pipe';
import { yearFrom, YearSelect } from '../ui/year-select';
import { BalanceDialog } from './balance-dialog';
import { QuestionDialog } from './question-dialog';

type Balance = CashAuditResponse['balances'][number];
type Question = CashAuditResponse['questions'][number];

@Component({
  selector: 'vm-cash-audit-page',
  imports: [DatePipe, RouterLink, TranslocoPipe, NgIcon, VmBadge, VmButton, VmCard, VmIconButton, VmTable, DownloadMenu, SectionProblem, EuroPipe, YearSelect, BalanceDialog, QuestionDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './audit-page.html',
})
export class AuditPage {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);
  private readonly confirm = inject(ConfirmService);
  private readonly session = inject(SessionStore);

  readonly year = input<string>();

  protected readonly rolesPath = APP_ROUTES.system.roles;
  protected readonly canExport = computed(() => this.session.can('accounting.audit'));
  protected readonly canOpenRoles = computed(() => this.session.can('role.view'));
  protected readonly selectedYear = computed(() => yearFrom(this.year()));
  protected readonly audit = rxResource({
    params: () => this.selectedYear(),
    stream: ({ params }) => this.api.get(apiUrl('accounting', 'audit'), cashAuditResponseSchema, { year: params }),
  });
  protected readonly data = computed(() => valueOr(this.audit, null));
  protected readonly alsoBooking = computed(() => (this.audit.hasValue() ? this.audit.value().auditors.filter((auditor) => auditor.alsoBooks).map((auditor) => auditor.name) : []));
  protected readonly downloads = computed<DownloadOption[]>(() => [{ href: withQuery(apiUrl('accounting', 'auditExport'), { year: this.selectedYear() }), format: 'zip' }]);
  protected readonly editingBalance = signal(false);
  protected readonly balance = signal<Balance | null>(null);
  protected readonly writing = signal(false);
  protected readonly question = signal<Question | null>(null);
  protected readonly busy = signal(false);

  protected entryPath(entryId: string): string {
    return appPath(APP_ROUTES.accounting.entry, { entryId });
  }

  protected receiptUrl(receiptId: string): string {
    return apiUrl('accounting', 'receiptFile', { receiptId });
  }

  protected balanceState(row: Balance): 'open' | 'match' | 'differs' {
    if (row.countedCents === null) return 'open';
    return row.countedCents === row.expectedCents ? 'match' : 'differs';
  }

  protected edit(row: Balance): void {
    this.balance.set(row);
    this.editingBalance.set(true);
  }

  protected write(question: Question | null): void {
    this.question.set(question);
    this.writing.set(true);
  }

  protected async resolve(question: Question): Promise<void> {
    const done = await this.actions.runOnce(() => this.api.postVoid(apiUrl('accounting', 'resolveQuestion', { questionId: question.id })), { success: { key: 'accounting.audit.resolved' } });
    if (done) this.audit.reload();
  }

  protected async finish(year: number): Promise<void> {
    if (!(await this.confirm.confirm('accounting.audit.finishTitle', 'accounting.audit.finishText', { year }, 'accounting.closing.finish'))) return;
    const done = await this.actions.runOnce(() => this.api.postVoid(apiUrl('accounting', 'finishAudit'), { year }), { busy: this.busy, success: { key: 'accounting.audit.finishDone', params: { year } } });
    if (done) this.audit.reload();
  }
}
