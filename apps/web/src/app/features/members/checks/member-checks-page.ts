import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import {
  APP_ROUTES,
  apiUrl,
  appPath,
  checksSummaryResponseSchema,
  dataQualityResponseSchema,
  DEADLINE_WINDOW_DAYS,
  deadlinesResponseSchema,
  yearEndResponseSchema,
  type YearEndCase,
  type YearEndResponse,
} from '@vm-web/shared';
import { VmBadge, VmCard, VmTable } from '@vm-web/ui';
import { of } from 'rxjs';

import { ApiClient } from '../../../core/api/api-client';
import { PageProblem } from '../../../shared/ui/page-problem';
import { FeePipe } from '../ui/fee.pipe';
import { familyName } from '../ui/membership-names';
import { YearEndActions } from '../ui/year-end-actions';
import { YearEndText } from '../ui/year-end-text';

export const CHECK_TABS = ['year-end', 'data-quality', 'deadlines'] as const;
export type CheckTab = (typeof CHECK_TABS)[number];

@Component({
  selector: 'vm-member-checks-page',
  imports: [RouterLink, TranslocoPipe, DatePipe, VmBadge, VmCard, VmTable, PageProblem, FeePipe, YearEndText, YearEndActions],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './member-checks-page.html',
})
export class MemberChecksPage {
  private readonly api = inject(ApiClient);

  readonly tab = input<string>();

  protected readonly path = APP_ROUTES.members.checks;
  protected readonly tabs = CHECK_TABS;
  protected readonly windowDays = DEADLINE_WINDOW_DAYS;
  protected readonly current = computed<CheckTab>(() => {
    const wanted = this.tab() as CheckTab;
    return this.tabs.includes(wanted) ? wanted : this.tabs[0];
  });

  protected readonly summary = rxResource({ stream: () => this.api.get(apiUrl('checks', 'summary'), checksSummaryResponseSchema) });
  protected readonly yearEndResource = rxResource({
    params: () => (this.current() === 'year-end' ? true : undefined),
    stream: () => this.api.get(apiUrl('checks', 'yearEnd'), yearEndResponseSchema),
  });
  private readonly resolvedYearEnd = signal<YearEndResponse | null>(null);
  protected readonly yearEnd = computed(() => this.resolvedYearEnd() ?? (this.yearEndResource.hasValue() ? this.yearEndResource.value() : null));
  protected readonly quality = rxResource({
    params: () => (this.current() === 'data-quality' ? true : undefined),
    stream: ({ params }) => (params ? this.api.get(apiUrl('checks', 'dataQuality'), dataQualityResponseSchema) : of(null)),
  });
  protected readonly deadlines = rxResource({
    params: () => (this.current() === 'deadlines' ? true : undefined),
    stream: ({ params }) => (params ? this.api.get(apiUrl('checks', 'deadlines'), deadlinesResponseSchema) : of(null)),
  });

  protected readonly kindCounts = computed(() => {
    const items = this.yearEnd()?.items ?? [];
    return {
      limit: items.filter((c) => c.kind === 'limit-exceeded').length,
      model: items.filter((c) => c.kind === 'model-outgrown' || c.kind === 'single-remaining' || c.kind === 'model-removed').length,
      proof: items.filter((c) => c.kind === 'proof-expiring').length,
    };
  });

  protected count(tab: CheckTab): number | null {
    if (!this.summary.hasValue()) return null;
    const s = this.summary.value();
    if (tab === 'year-end') return s.yearEnd.active ? s.yearEnd.count : 0;
    return tab === 'data-quality' ? s.dataQuality : s.deadlines;
  }

  protected membershipTitle(c: YearEndCase): string {
    return c.membership.isGroup ? `${familyName(c.membership.names)}` : (c.person?.name ?? familyName(c.membership.names));
  }

  protected membershipLink(c: YearEndCase): string {
    if (!c.membership.isGroup && c.person) return appPath(APP_ROUTES.members.member, { memberId: c.person.id });
    return appPath(APP_ROUTES.members.membership, { membershipId: c.membership.id });
  }

  protected memberLink(memberId: string): string {
    return appPath(APP_ROUTES.members.member, { memberId });
  }

  protected tone(c: YearEndCase): 'error' | 'warning' | 'primary' {
    if (c.kind === 'limit-exceeded') return 'error';
    return c.kind === 'proof-expiring' ? 'warning' : 'primary';
  }

  protected resolved(value: YearEndResponse): void {
    this.resolvedYearEnd.set(value);
    this.summary.reload();
  }

  protected tabQuery(t: CheckTab): Record<string, string | null> {
    return { tab: t === this.tabs[0] ? null : t };
  }

  protected targetQuery(target: 'master-data' | 'membership' | 'honors'): Record<string, string | null> {
    return { tab: target === 'master-data' ? null : target };
  }
}
