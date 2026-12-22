import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon } from '@ng-icons/core';
import { APP_ROUTES, apiUrl, appPath, memberHeaderResponseSchema } from '@vm-web/shared';

import { ApiClient } from '../../../core/api/api-client';
import { SessionStore } from '../../../core/auth/session.store';
import { focusSectionFromUrl } from '../../../core/a11y/section-focus';
import { usePageName } from '../../../core/layout/page';
import { valueOr } from '../../../core/util/resource-value';
import { PageProblem } from '../../../shared/ui/page-problem';
import { DeleteMemberDialog } from './delete-member-dialog';
import { ExitDialog } from './exit-dialog';
import { MemberEnsembles } from './member-ensembles';
import { MemberHead } from './member-head';
import { MemberMasterData } from './member-master-data';
import { MemberAchievements } from '../achievements/member-achievements';
import { AuditLog } from '../audit/audit-log';
import { MemberPrivacy } from '../privacy/member-privacy';
import { MemberMembership } from './member-membership';
import { StatusHistory } from './status-history';
import { TabNav } from '../../../shared/ui/tab-nav';

export const MEMBER_TABS = ['master-data', 'membership', 'honors', 'privacy', 'audit'] as const;
export type MemberTab = (typeof MEMBER_TABS)[number];

@Component({
  selector: 'vm-member-page',
  imports: [TabNav, RouterLink, TranslocoPipe, NgIcon, PageProblem, MemberHead, MemberMasterData, MemberEnsembles, StatusHistory, MemberMembership, MemberAchievements, MemberPrivacy, AuditLog, ExitDialog, DeleteMemberDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './member-page.html',
})
export class MemberPage {
  private readonly api = inject(ApiClient);
  private readonly router = inject(Router);
  private readonly session = inject(SessionStore);

  readonly memberId = input.required<string>();
  readonly tab = input<string>();

  protected readonly listPath = APP_ROUTES.members.root;
  private readonly tabIds: readonly MemberTab[] = this.session.access()?.isAdmin ? MEMBER_TABS : MEMBER_TABS.filter((t) => t !== 'audit');
  protected readonly tabs = this.tabIds.map((id) => ({ id, labelKey: `members.detail.tabs.${id}` }));
  protected readonly current = computed<MemberTab>(() => {
    const wanted = this.tab() as MemberTab;
    return this.tabIds.includes(wanted) ? wanted : this.tabIds[0];
  });
  protected readonly selfPath = computed(() => appPath(APP_ROUTES.members.member, { memberId: this.memberId() }));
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
    focusSectionFromUrl();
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
