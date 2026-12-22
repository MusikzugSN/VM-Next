import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCircleAlert, lucideCircleCheck, lucideTriangleAlert } from '@ng-icons/lucide';
import { APP_ROUTES, apiUrl, closingResponseSchema, monthStart, type ClosingResponse } from '@vm-web/shared';
import { VmBadge, VmButton, VmCard, VmTable } from '@vm-web/ui';

import { ActionRunner, ConfirmService } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { PluralPipe } from '../../../core/i18n/plural.pipe';
import { valueOr } from '../../../core/util/resource-value';
import { SectionProblem } from '../../../shared/ui/section-problem';
import { EuroPipe } from '../ui/euro.pipe';
import { yearFrom, YearSelect } from '../ui/year-select';

type NextMonth = NonNullable<ClosingResponse['next']>;

const MONTH_FORMAT = new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric', timeZone: 'UTC' });

@Component({
  selector: 'vm-closing-page',
  imports: [DatePipe, RouterLink, TranslocoPipe, NgIcon, PluralPipe, VmBadge, VmButton, VmCard, VmTable, SectionProblem, EuroPipe, YearSelect],
  viewProviders: [provideIcons({ lucideCircleAlert, lucideCircleCheck, lucideTriangleAlert })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './closing-page.html',
})
export class ClosingPage {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);
  private readonly confirm = inject(ConfirmService);

  readonly year = input<string>();

  protected readonly entriesPath = APP_ROUTES.accounting.entries;
  protected readonly monthStart = monthStart;
  protected readonly selectedYear = computed(() => yearFrom(this.year()));
  protected readonly closing = rxResource({
    params: () => this.selectedYear(),
    stream: ({ params }) => this.api.get(apiUrl('accounting', 'closing'), closingResponseSchema, { year: params }),
  });
  protected readonly data = computed(() => valueOr(this.closing, null));
  protected readonly busy = signal(false);
  protected readonly checks = computed(() => {
    const next = this.closing.hasValue() ? this.closing.value().next : null;
    if (!next) return [];
    return [
      { key: 'monthOver', state: next.blockers.includes('month-not-over') ? 'error' : 'done', count: 0, tab: null },
      { key: 'drafts', state: next.drafts ? 'error' : 'done', count: next.drafts, tab: 'drafts' },
      { key: 'receipts', state: next.withoutReceipt ? 'warning' : 'done', count: next.withoutReceipt, tab: 'without-receipt' },
      { key: 'balances', state: next.negativeAccounts.length ? 'warning' : 'done', count: next.negativeAccounts.length, tab: null },
    ] as const;
  });

  protected negativeNames(next: NextMonth): string {
    return next.negativeAccounts.map((account) => account.name).join(', ');
  }

  protected async closeMonth(next: NextMonth): Promise<void> {
    const month = MONTH_FORMAT.format(new Date(monthStart(next.year, next.month)));
    if (!(await this.confirm.confirm('accounting.closing.monthTitle', 'accounting.closing.monthText', { month }, 'accounting.closing.finish'))) return;
    await this.run('closeMonth', { year: next.year, month: next.month }, 'accounting.closing.monthDone', { month });
  }

  protected async closeYear(year: number): Promise<void> {
    if (!(await this.confirm.confirm('accounting.closing.yearTitle', 'accounting.closing.yearText', { year, next: year + 1 }, 'accounting.closing.finish'))) return;
    await this.run('closeYear', { year }, 'accounting.closing.yearDone', { year });
  }

  private async run(route: 'closeMonth' | 'closeYear', body: object, key: string, params: Record<string, unknown>): Promise<void> {
    await this.actions.runOnce(() => this.api.postVoid(apiUrl('accounting', route), body), { busy: this.busy, success: { key, params } });
    this.closing.reload();
  }
}
