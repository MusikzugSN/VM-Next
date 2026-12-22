import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import {
  APP_ROUTES,
  apiUrl,
  appPath,
  dataQualityResponseSchema,
  DEADLINE_WINDOW_DAYS,
  deadlinesResponseSchema,
  violationGroupOf,
  VIOLATION_GROUPS,
  yearEndResponseSchema,
  type YearEndCase,
  type CheckTarget,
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
import { CHECK_SECTIONS, type CheckSection } from './check-section';
import { BackLink } from '../../../shared/ui/back-link';

@Component({
  selector: 'vm-member-checks-page',
  imports: [BackLink, RouterLink, NgTemplateOutlet, TranslocoPipe, DatePipe, VmBadge, VmCard, VmTable, PageProblem, FeePipe, YearEndText, YearEndActions],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './member-checks-page.html',
})
export class MemberChecksPage {
  protected readonly tasksPath = APP_ROUTES.members.tasks;
  private readonly api = inject(ApiClient);

  readonly section = input<CheckSection>('violations');

  protected readonly windowDays = DEADLINE_WINDOW_DAYS;
  protected readonly current = computed<CheckSection>(() => (CHECK_SECTIONS.includes(this.section()) ? this.section() : 'violations'));

  protected readonly yearEndResource = rxResource({
    params: () => (this.current() === 'violations' ? true : undefined),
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

  protected readonly groups = VIOLATION_GROUPS;
  protected readonly currentCases = computed(() => (this.yearEnd()?.items ?? []).filter((c) => c.current));
  protected readonly upcomingCases = computed(() => (this.yearEnd()?.items ?? []).filter((c) => !c.current));
  protected readonly groupCounts = computed(() => {
    const counts = { limit: { current: 0, upcoming: 0 }, model: { current: 0, upcoming: 0 }, proof: { current: 0, upcoming: 0 } };
    for (const c of this.yearEnd()?.items ?? []) counts[violationGroupOf(c.kind)][c.current ? 'current' : 'upcoming'] += 1;
    return counts;
  });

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

  protected tone(c: YearEndCase): 'error' | 'warning' {
    return c.current ? 'error' : 'warning';
  }

  protected resolved(value: YearEndResponse): void {
    this.resolvedYearEnd.set(value);
  }

  protected targetQuery(target: CheckTarget): Record<string, string | null> {
    return { tab: target === 'master-data' ? null : target };
  }
}
