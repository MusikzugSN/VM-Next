import { ChangeDetectionStrategy, Component, computed, effect, inject, input, model, output, signal, untracked } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { apiUrl, MEMBERSHIP_LIMITS, membershipDetailSchema, type MembershipDetail } from '@vm-web/shared';
import { VmField, VmFieldLabel, VmTextarea } from '@vm-web/ui';

import { ActionRunner } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { FormDialog, runDialogSave } from '../../../shared/ui/form-dialog';

@Component({
  selector: 'vm-override-dialog',
  imports: [TranslocoPipe, VmField, VmFieldLabel, VmTextarea, FormDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  templateUrl: './override-dialog.html',
})
export class OverrideDialog {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);

  readonly open = model(false);
  readonly membershipId = input.required<string>();
  readonly changed = output<MembershipDetail>();

  protected readonly max = MEMBERSHIP_LIMITS.overrideReason;
  protected readonly reason = signal('');
  protected readonly busy = signal(false);
  protected readonly valid = computed(() => !!this.reason().trim());

  constructor() {
    effect(() => {
      if (this.open()) untracked(() => this.reason.set(''));
    });
  }

  protected submit(): void {
    if (!this.valid() || this.busy()) return;
    void runDialogSave({ busy: this.busy, open: this.open }, async () => {
      const done = await this.actions.runOnce(
        () => this.api.post(apiUrl('memberships', 'overrideLimit', { membershipId: this.membershipId() }), { reason: this.reason().trim() }, membershipDetailSchema),
        { success: { key: 'members.membership.overrideSaved' } },
      );
      if (done) this.changed.emit(done.value);
      return !!done;
    });
  }
}
