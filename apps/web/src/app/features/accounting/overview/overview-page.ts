import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon } from '@ng-icons/core';
import { accountingOverviewResponseSchema, APP_QUERY, APP_ROUTES, apiUrl, monthStart } from '@vm-web/shared';
import { VmBadge, VmCard } from '@vm-web/ui';

import { ApiClient } from '../../../core/api/api-client';
import { PluralPipe } from '../../../core/i18n/plural.pipe';
import { SectionProblem } from '../../../shared/ui/section-problem';
import { CreateEntryButtons } from '../entries/create-entry-buttons';
import { EntryList } from '../entries/entry-list';
import { EuroPipe } from '../ui/euro.pipe';

@Component({
  selector: 'vm-overview-page',
  imports: [DatePipe, RouterLink, TranslocoPipe, NgIcon, PluralPipe, VmBadge, VmCard, SectionProblem, CreateEntryButtons, EntryList, EuroPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './overview-page.html',
})
export class OverviewPage {
  private readonly api = inject(ApiClient);

  protected readonly routes = APP_ROUTES.accounting;
  protected readonly monthStart = monthStart;
  protected readonly accountQuery = (id: string): Record<string, string> => ({ [APP_QUERY.account]: id });
  protected readonly overview = rxResource({ stream: () => this.api.get(apiUrl('accounting', 'overview'), accountingOverviewResponseSchema) });
  protected readonly data = computed(() => (this.overview.hasValue() ? this.overview.value() : null));
  protected readonly todos = computed(() => {
    const data = this.data();
    if (!data) return [];
    return [
      { key: 'openClaims', count: data.openClaims, path: this.routes.claims, tab: 'open' },
      { key: 'drafts', count: data.drafts, path: this.routes.entries, tab: 'drafts' },
      { key: 'openReceipts', count: data.openReceipts, path: this.routes.receipts, tab: 'open' },
      { key: 'withoutReceipt', count: data.withoutReceipt, path: this.routes.entries, tab: 'without-receipt' },
      { key: 'openQuestions', count: data.openQuestions, path: this.routes.audit, tab: null },
    ].filter((todo) => todo.count > 0);
  });
  protected readonly business = computed(() => {
    const business = this.data()?.business;
    if (!business) return null;
    const state = business.incomeCents > business.limitCents ? 'above' : business.incomeCents >= business.warnCents ? 'near' : 'below';
    const percent = business.limitCents ? Math.min(100, Math.max(0, (business.incomeCents / business.limitCents) * 100)) : 0;
    return { ...business, state, width: `${percent}%` };
  });
}
