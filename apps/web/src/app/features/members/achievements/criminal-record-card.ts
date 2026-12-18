import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { TranslocoPipe } from '@jsverse/transloco';
import { addYears, apiUrl, CRIMINAL_RECORD_RESUBMIT_YEARS, criminalRecordNotesResponseSchema, QUALIFICATION_LIMITS, type CriminalRecordNotesResponse } from '@vm-web/shared';
import { VmBadge, VmButton, VmCard, VmField, VmFieldLabel, VmInput } from '@vm-web/ui';

import { ActionRunner } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { SessionStore } from '../../../core/auth/session.store';
import { MemberTasksCountStore } from '../../../core/members/member-tasks-count.store';
import { FormDialog, runDialogSave } from '../../../shared/ui/form-dialog';
import { NgIcon } from '@ng-icons/core';

@Component({
  selector: 'vm-criminal-record-card',
  imports: [NgIcon, TranslocoPipe, DatePipe, VmBadge, VmButton, VmCard, VmField, VmFieldLabel, VmInput, FormDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './criminal-record-card.html',
})
export class CriminalRecordCard {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);
  private readonly session = inject(SessionStore);
  private readonly counts = inject(MemberTasksCountStore);

  readonly memberId = input.required<string>();

  protected readonly canEdit = computed(() => this.session.can('member.criminal-record'));
  protected readonly years = CRIMINAL_RECORD_RESUBMIT_YEARS;
  protected readonly max = QUALIFICATION_LIMITS.inspectedBy;
  protected readonly resource = rxResource({
    params: () => this.memberId(),
    stream: ({ params }) => this.api.get(apiUrl('members', 'criminalRecordNotes', { memberId: params }), criminalRecordNotesResponseSchema),
  });
  private readonly saved = signal<CriminalRecordNotesResponse | null>(null);
  protected readonly data = computed(() => this.saved() ?? (this.resource.hasValue() ? this.resource.value() : null));

  protected readonly open = signal(false);
  protected readonly busy = signal(false);
  protected readonly inspectedOn = signal('');
  protected readonly inspectedBy = signal('');
  protected readonly issuedOn = signal('');
  protected readonly resubmitOn = signal('');
  protected readonly valid = computed(
    () => !!this.inspectedOn() && !!this.inspectedBy().trim() && !!this.issuedOn() && this.issuedOn() <= this.inspectedOn() && !!this.resubmitOn() && this.resubmitOn() > this.issuedOn(),
  );

  constructor() {
    effect(() => {
      if (!this.open()) return;
      untracked(() => {
        const today = this.data()?.today ?? '';
        this.inspectedOn.set(today);
        this.inspectedBy.set(this.session.user()?.name ?? '');
        this.issuedOn.set('');
        this.resubmitOn.set('');
      });
    });
  }

  protected setIssued(value: string): void {
    this.issuedOn.set(value);
    if (value) this.resubmitOn.set(addYears(value, this.years));
  }

  protected submit(): void {
    if (!this.valid() || this.busy()) return;
    const body = { inspectedOn: this.inspectedOn(), inspectedBy: this.inspectedBy().trim(), issuedOn: this.issuedOn(), resubmitOn: this.resubmitOn() };
    void runDialogSave({ busy: this.busy, open: this.open }, async () => {
      const done = await this.actions.runOnce(() => this.api.post(apiUrl('members', 'addCriminalRecordNote', { memberId: this.memberId() }), body, criminalRecordNotesResponseSchema), {
        success: { key: 'members.criminalRecord.saved' },
      });
      if (done) {
        this.saved.set(done.value);
        this.counts.refresh();
      }
      return !!done;
    });
  }
}
