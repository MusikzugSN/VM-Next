import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { TranslocoPipe } from '@jsverse/transloco';
import { apiUrl, memberMembershipResponseSchema, type MemberMembershipResponse, type MembershipDetail } from '@vm-web/shared';
import { VmButton, VmCard } from '@vm-web/ui';

import { ApiClient } from '../../../core/api/api-client';
import { MemberTasksCountStore } from '../../../core/members/member-tasks-count.store';
import { SectionProblem } from '../../../shared/ui/section-problem';
import { MembershipView } from '../membership/membership-view';
import { JoinMembershipDialog } from '../ui/join-membership-dialog';
import { CreateMembershipDialog } from './create-membership-dialog';
import { ProofDialog } from './proof-dialog';
import { NgIcon } from '@ng-icons/core';

@Component({
  selector: 'vm-member-membership',
  imports: [NgIcon, TranslocoPipe, DatePipe, VmButton, VmCard, SectionProblem, MembershipView, JoinMembershipDialog, CreateMembershipDialog, ProofDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-5' },
  templateUrl: './member-membership.html',
})
export class MemberMembership {
  private readonly api = inject(ApiClient);
  private readonly counts = inject(MemberTasksCountStore);

  readonly memberId = input.required<string>();
  readonly name = input.required<string>();
  readonly changed = output<void>();

  protected readonly resource = rxResource({
    params: () => this.memberId(),
    stream: ({ params }) => this.api.get(apiUrl('members', 'membership', { memberId: params }), memberMembershipResponseSchema),
  });
  private readonly saved = signal<MemberMembershipResponse | null>(null);
  protected readonly data = computed(() => this.saved() ?? (this.resource.hasValue() ? this.resource.value() : null));

  protected readonly creating = signal(false);
  protected readonly joining = signal(false);
  protected readonly recording = signal(false);

  protected proofExpired(data: MemberMembershipResponse): boolean {
    return !!data.trainingProof && data.trainingProof.until < data.today;
  }

  protected apply(value: MemberMembershipResponse): void {
    this.saved.set(value);
    this.counts.refresh();
    this.changed.emit();
  }

  protected applyMembership(detail: MembershipDetail): void {
    const data = this.data();
    if (data) this.saved.set({ ...data, membership: detail });
    this.changed.emit();
  }

  protected reload(): void {
    this.saved.set(null);
    this.counts.refresh();
    this.resource.reload();
    this.changed.emit();
  }
}
