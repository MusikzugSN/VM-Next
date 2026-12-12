import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideChevronLeft } from '@ng-icons/lucide';
import { APP_ROUTES, apiUrl, membershipDetailSchema, type MembershipDetail } from '@vm-web/shared';

import { ApiClient } from '../../../core/api/api-client';
import { usePageName } from '../../../core/layout/page';
import { PageProblem } from '../../../shared/ui/page-problem';
import { membershipTitle } from '../ui/membership-names';
import { MembershipView } from './membership-view';

@Component({
  selector: 'vm-membership-page',
  imports: [RouterLink, TranslocoPipe, NgIcon, PageProblem, MembershipView],
  viewProviders: [provideIcons({ lucideChevronLeft })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './membership-page.html',
})
export class MembershipPage {
  private readonly api = inject(ApiClient);

  readonly membershipId = input.required<string>();

  protected readonly listPath = APP_ROUTES.members.root;
  protected readonly resource = rxResource({
    params: () => this.membershipId(),
    stream: ({ params }) => this.api.get(apiUrl('memberships', 'detail', { membershipId: params }), membershipDetailSchema),
  });
  private readonly saved = signal<MembershipDetail | null>(null);
  protected readonly data = computed(() => {
    const saved = this.saved();
    if (saved && saved.id === this.membershipId()) return saved;
    return this.resource.hasValue() ? this.resource.value() : null;
  });

  constructor() {
    usePageName(() => {
      const data = this.data();
      return data ? membershipTitle(data) : undefined;
    });
  }

  protected update(detail: MembershipDetail): void {
    this.saved.set(detail);
  }

  protected reload(): void {
    this.saved.set(null);
    this.resource.reload();
  }
}
