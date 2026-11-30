import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideChevronLeft } from '@ng-icons/lucide';
import { APP_ROUTES, apiUrl, memberHeaderResponseSchema } from '@vm-web/shared';

import { ApiClient } from '../../../core/api/api-client';
import { usePageName } from '../../../core/layout/page';
import { valueOr } from '../../../core/util/resource-value';
import { PageProblem } from '../../../shared/ui/page-problem';
import { DeleteMemberDialog } from './delete-member-dialog';
import { ExitDialog } from './exit-dialog';
import { MemberEnsembles } from './member-ensembles';
import { MemberHead } from './member-head';
import { MemberMasterData } from './member-master-data';
import { StatusHistory } from './status-history';

@Component({
  selector: 'vm-member-page',
  imports: [RouterLink, TranslocoPipe, NgIcon, PageProblem, MemberHead, MemberMasterData, MemberEnsembles, StatusHistory, ExitDialog, DeleteMemberDialog],
  viewProviders: [provideIcons({ lucideChevronLeft })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './member-page.html',
})
export class MemberPage {
  private readonly api = inject(ApiClient);
  private readonly router = inject(Router);

  readonly memberId = input.required<string>();

  protected readonly listPath = APP_ROUTES.members.root;
  protected readonly header = rxResource({
    params: () => this.memberId(),
    stream: ({ params }) => this.api.get(apiUrl('members', 'header', { memberId: params }), memberHeaderResponseSchema),
  });
  protected readonly member = computed(() => valueOr(this.header, null));
  protected readonly statusVersion = signal(0);
  protected readonly exiting = signal(false);
  protected readonly deleting = signal(false);

  constructor() {
    usePageName(() => this.member()?.name);
  }

  protected refreshHeader(): void {
    this.header.reload();
  }

  protected exited(): void {
    this.statusVersion.update((v) => v + 1);
    this.header.reload();
  }

  protected deleted(): void {
    void this.router.navigateByUrl(this.listPath);
  }
}
