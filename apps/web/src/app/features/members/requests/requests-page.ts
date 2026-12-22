import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { APP_ROUTES, apiUrl, appPath, changeRequestSchema, REQUEST_STATES, REQUEST_TYPES, requestsInboxResponseSchema, type ChangeRequest } from '@vm-web/shared';
import { VmBadge, VmButton, VmCard, VmField, VmFieldLabel, VmSelect } from '@vm-web/ui';
import { firstValueFrom } from 'rxjs';

import { ActionRunner } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { MemberTasksCountStore } from '../../../core/members/member-tasks-count.store';
import { FormDialog } from '../../../shared/ui/form-dialog';
import { SectionProblem } from '../../../shared/ui/section-problem';
import { ChangeRequestActions } from '../privacy/change-request-actions';
import { ChangeRequestItem, changeTone } from '../privacy/change-request-item';
import { RejectDialog } from '../privacy/reject-dialog';
import { ApplicationDialog, applicationTone } from './application-dialog';
import { NgIcon } from '@ng-icons/core';
import { BackLink } from '../../../shared/ui/back-link';
import { selectOr } from '../../../core/util/resource-value';
import { TabNav } from '../../../shared/ui/tab-nav';

type RequestState = (typeof REQUEST_STATES)[number];
type RequestType = (typeof REQUEST_TYPES)[number];

@Component({
  selector: 'vm-requests-page',
  imports: [TabNav, BackLink, NgIcon, TranslocoPipe, DatePipe, RouterLink, VmBadge, VmButton, VmCard, VmField, VmFieldLabel, VmSelect, FormDialog, SectionProblem, ChangeRequestItem, RejectDialog, ApplicationDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './requests-page.html',
})
export class RequestsPage {
  protected readonly tasksPath = APP_ROUTES.members.tasks;
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);
  private readonly decisions = inject(ChangeRequestActions);
  private readonly counts = inject(MemberTasksCountStore);

  readonly tab = input<string>();

  protected readonly path = APP_ROUTES.members.taskRequests;
  protected readonly types = REQUEST_TYPES;
  protected readonly applicationId = signal<string | null>(null);
  protected readonly applicationOpen = signal(false);
  protected readonly state = computed<RequestState>(() => (this.tab() === 'done' ? 'done' : 'open'));
  protected readonly type = signal<RequestType>('all');
  protected readonly inbox = rxResource({
    params: () => ({ state: this.state(), type: this.type() }),
    stream: ({ params }) => this.api.get(apiUrl('requests', 'inbox'), requestsInboxResponseSchema, params),
  });

  protected readonly tabs = computed(() =>
    REQUEST_STATES.map((id) => ({ id, labelKey: `members.requests.stateTabs.${id}`, count: id === 'open' ? selectOr(this.inbox, (v) => v.counts.open, 0) : null })),
  );

  protected readonly detail = signal<ChangeRequest | null>(null);
  protected readonly detailOpen = signal(false);
  protected readonly rejectOpen = signal(false);
  protected readonly busy = signal(false);

  protected memberPath(id: string): string {
    return appPath(APP_ROUTES.members.member, { memberId: id });
  }

  protected tone(type: 'application' | 'change', state: string) {
    return type === 'application' ? applicationTone(state as Parameters<typeof applicationTone>[0]) : changeTone(state as Parameters<typeof changeTone>[0]);
  }

  protected openItem(item: { id: string; type: 'application' | 'change' }): void {
    if (item.type === 'change') {
      void this.open(item.id);
      return;
    }
    this.applicationId.set(item.id);
    this.applicationOpen.set(true);
  }

  protected applicationDecided(): void {
    this.inbox.reload();
    this.counts.refresh();
  }

  protected async open(id: string): Promise<void> {
    const done = await this.actions.run(() => firstValueFrom(this.api.get(apiUrl('requests', 'change', { requestId: id }), changeRequestSchema)));
    if (!done) return;
    this.detail.set(done.value);
    this.detailOpen.set(true);
  }

  protected async apply(): Promise<void> {
    const request = this.detail();
    if (!request || this.busy()) return;
    this.busy.set(true);
    const done = await this.decisions.apply(request);
    this.busy.set(false);
    if (done) this.finish();
  }

  protected async reject(reason: string): Promise<void> {
    const request = this.detail();
    if (!request) return;
    this.busy.set(true);
    const done = await this.decisions.reject(request, reason);
    this.busy.set(false);
    if (done) {
      this.rejectOpen.set(false);
      this.finish();
    }
  }

  private finish(): void {
    this.detailOpen.set(false);
    this.inbox.reload();
    this.counts.refresh();
  }
}
