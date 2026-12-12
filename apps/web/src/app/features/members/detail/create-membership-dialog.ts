import { ChangeDetectionStrategy, Component, computed, effect, inject, input, model, output, signal, untracked } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { apiUrl, memberMembershipResponseSchema, type MemberMembershipResponse, type MembershipModelRef } from '@vm-web/shared';
import { VmField, VmFieldLabel, VmInput, VmSelect } from '@vm-web/ui';

import { ActionRunner } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { FormDialog, runDialogSave } from '../../../shared/ui/form-dialog';
import { ModelFee } from '../ui/model-fee';

@Component({
  selector: 'vm-create-membership-dialog',
  imports: [TranslocoPipe, VmField, VmFieldLabel, VmInput, VmSelect, FormDialog, ModelFee],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  templateUrl: './create-membership-dialog.html',
})
export class CreateMembershipDialog {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);

  readonly open = model(false);
  readonly memberId = input.required<string>();
  readonly models = input.required<readonly MembershipModelRef[]>();
  readonly defaultDate = input.required<string>();
  readonly created = output<MemberMembershipResponse>();

  protected readonly modelKey = signal('');
  protected readonly from = signal('');
  protected readonly busy = signal(false);
  protected readonly chosen = computed(() => this.models().find((m) => m.key === this.modelKey()) ?? null);
  protected readonly valid = computed(() => !!this.chosen() && !!this.from());

  constructor() {
    effect(() => {
      if (!this.open()) return;
      untracked(() => {
        this.modelKey.set('');
        this.from.set(this.defaultDate());
      });
    });
  }

  protected submit(): void {
    if (!this.valid() || this.busy()) return;
    const body = { modelKey: this.modelKey(), from: this.from() };
    void runDialogSave({ busy: this.busy, open: this.open }, async () => {
      const done = await this.actions.runOnce(() => this.api.post(apiUrl('members', 'createMembership', { memberId: this.memberId() }), body, memberMembershipResponseSchema), {
        success: { key: 'members.membership.created' },
      });
      if (done) this.created.emit(done.value);
      return !!done;
    });
  }
}
