import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideAward, lucideDatabase, lucideFileText, lucideHourglass, lucideInbox, lucideScale } from '@ng-icons/lucide';
import { TranslocoPipe } from '@jsverse/transloco';
import { apiUrl, checksSummaryResponseSchema } from '@vm-web/shared';
import { VmCard } from '@vm-web/ui';

import { ApiClient } from '../../../core/api/api-client';
import { MemberTasksCountStore } from '../../../core/members/member-tasks-count.store';
import { PluralPipe } from '../../../core/i18n/plural.pipe';
import { SectionProblem } from '../../../shared/ui/section-problem';
import { taskTiles } from './task-tiles';

@Component({
  selector: 'vm-tasks-page',
  imports: [RouterLink, NgIcon, TranslocoPipe, PluralPipe, VmCard, SectionProblem],
  viewProviders: [provideIcons({ lucideInbox, lucideScale, lucideDatabase, lucideHourglass, lucideAward, lucideFileText })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './tasks-page.html',
})
export class TasksPage {
  private readonly api = inject(ApiClient);

  protected readonly summary = rxResource({ stream: () => this.api.get(apiUrl('checks', 'summary'), checksSummaryResponseSchema) });
  protected readonly tiles = computed(() => (this.summary.hasValue() ? taskTiles(this.summary.value()) : null));

  constructor() {
    inject(MemberTasksCountStore).refresh();
  }
}
