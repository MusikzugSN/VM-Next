import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucidePencil, lucideTrash2 } from '@ng-icons/lucide';
import { apiUrl, memberQualificationsResponseSchema, type MemberQualification, type MemberQualificationsResponse } from '@vm-web/shared';
import { VmBadge, VmButton, VmCard, VmIconButton, VmTable } from '@vm-web/ui';

import { ConfirmService } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { PageProblem } from '../../../shared/ui/page-problem';
import { QualificationDialog } from './qualification-dialog';

@Component({
  selector: 'vm-qualifications-card',
  imports: [TranslocoPipe, DatePipe, NgIcon, VmBadge, VmButton, VmCard, VmIconButton, VmTable, PageProblem, QualificationDialog],
  viewProviders: [provideIcons({ lucidePencil, lucideTrash2 })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './qualifications-card.html',
})
export class QualificationsCard {
  private readonly api = inject(ApiClient);
  private readonly confirm = inject(ConfirmService);

  readonly memberId = input.required<string>();
  readonly canWrite = input(false);

  protected readonly resource = rxResource({
    params: () => this.memberId(),
    stream: ({ params }) => this.api.get(apiUrl('members', 'qualifications', { memberId: params }), memberQualificationsResponseSchema),
  });
  private readonly saved = signal<MemberQualificationsResponse | null>(null);
  protected readonly data = computed(() => this.saved() ?? (this.resource.hasValue() ? this.resource.value() : null));
  protected readonly open = signal(false);
  protected readonly editing = signal<MemberQualification | null>(null);

  protected tone(q: MemberQualification): 'success' | 'warning' | 'error' {
    return q.state === 'valid' ? 'success' : q.state === 'expiring' ? 'warning' : 'error';
  }

  protected add(): void {
    this.editing.set(null);
    this.open.set(true);
  }

  protected edit(q: MemberQualification): void {
    this.editing.set(q);
    this.open.set(true);
  }

  protected async remove(q: MemberQualification): Promise<void> {
    const done = await this.confirm.confirmedDelete(
      'members.qualifications.removeTitle',
      'members.qualifications.removeText',
      { name: q.type.name },
      () => this.api.post(apiUrl('members', 'removeQualification', { memberId: this.memberId(), qualificationId: q.id }), {}, memberQualificationsResponseSchema),
      { success: { key: 'members.qualifications.removed' } },
    );
    if (done) this.saved.set(done.value);
  }
}
