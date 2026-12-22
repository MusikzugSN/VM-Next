import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { TranslocoPipe } from '@jsverse/transloco';
import { apiUrl, changeRequestListSchema, type ChangeRequest } from '@vm-web/shared';
import { VmButton, VmCard } from '@vm-web/ui';

import { ApiClient } from '../../../core/api/api-client';
import { SectionProblem } from '../../../shared/ui/section-problem';
import { ChangeRequestActions } from './change-request-actions';
import { ChangeRequestItem } from './change-request-item';
import { RejectDialog } from './reject-dialog';
import { NgIcon } from '@ng-icons/core';

@Component({
  selector: 'vm-member-changes-card',
  imports: [NgIcon, TranslocoPipe, VmButton, VmCard, SectionProblem, ChangeRequestItem, RejectDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './member-changes-card.html',
})
export class MemberChangesCard {
  private readonly api = inject(ApiClient);
  private readonly decisions = inject(ChangeRequestActions);

  readonly memberId = input.required<string>();
  readonly changed = output<void>();

  protected readonly resource = rxResource({
    params: () => this.memberId(),
    stream: ({ params }) => this.api.get(apiUrl('members', 'changeRequests', { memberId: params }), changeRequestListSchema),
  });
  protected readonly items = computed(() => (this.resource.hasValue() ? this.resource.value().items : []));
  protected readonly busy = signal(false);
  protected readonly rejecting = signal<ChangeRequest | null>(null);
  protected readonly rejectOpen = signal(false);

  protected async apply(request: ChangeRequest): Promise<void> {
    this.busy.set(true);
    const done = await this.decisions.apply(request);
    this.busy.set(false);
    if (done) this.updated();
  }

  protected startReject(request: ChangeRequest): void {
    this.rejecting.set(request);
    this.rejectOpen.set(true);
  }

  protected async reject(reason: string): Promise<void> {
    const request = this.rejecting();
    if (!request) return;
    this.busy.set(true);
    const done = await this.decisions.reject(request, reason);
    this.busy.set(false);
    if (done) {
      this.rejectOpen.set(false);
      this.updated();
    }
  }

  private updated(): void {
    this.resource.reload();
    this.changed.emit();
  }
}
