import { ChangeDetectionStrategy, Component, computed, effect, inject, input, model, output, signal, untracked } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { apiUrl, memberMembershipResponseSchema, suggestedProofUntil, type MemberMembershipResponse } from '@vm-web/shared';
import { VmField, VmFieldLabel, VmInput } from '@vm-web/ui';

import { ActionRunner } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { MemberChecksCountStore } from '../../../core/members/member-checks-count.store';
import { FormDialog, runDialogSave } from '../../../shared/ui/form-dialog';

@Component({
  selector: 'vm-proof-dialog',
  imports: [TranslocoPipe, VmField, VmFieldLabel, VmInput, FormDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  templateUrl: './proof-dialog.html',
})
export class ProofDialog {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);
  private readonly counts = inject(MemberChecksCountStore);

  readonly open = model(false);
  readonly memberId = input.required<string>();
  readonly today = input.required<string>();
  readonly proofMonths = input.required<number>();
  readonly saved = output<MemberMembershipResponse>();

  protected readonly provedOn = signal('');
  protected readonly until = signal('');
  protected readonly busy = signal(false);
  protected readonly valid = computed(() => !!this.provedOn() && !!this.until() && this.until() >= this.provedOn());

  constructor() {
    effect(() => {
      if (!this.open()) return;
      untracked(() => {
        this.provedOn.set(this.today());
        this.until.set(suggestedProofUntil(this.today(), this.proofMonths()));
      });
    });
  }

  protected setProvedOn(value: string): void {
    const previous = this.provedOn();
    this.provedOn.set(value);
    if (value && (!this.until() || this.until() === suggestedProofUntil(previous, this.proofMonths()))) this.until.set(suggestedProofUntil(value, this.proofMonths()));
  }

  protected submit(): void {
    if (!this.valid() || this.busy()) return;
    const body = { provedOn: this.provedOn(), until: this.until() };
    void runDialogSave({ busy: this.busy, open: this.open }, async () => {
      const done = await this.actions.runOnce(() => this.api.post(apiUrl('members', 'recordTrainingProof', { memberId: this.memberId() }), body, memberMembershipResponseSchema), {
        success: { key: 'members.membership.proofSaved' },
      });
      if (done) {
        this.counts.refresh();
        this.saved.emit(done.value);
      }
      return !!done;
    });
  }
}
