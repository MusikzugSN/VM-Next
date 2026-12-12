import { ChangeDetectionStrategy, Component, computed, effect, inject, input, model, output, signal, untracked } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { addDays, apiUrl, membershipDetailSchema, type MembershipDetail } from '@vm-web/shared';
import { VmField, VmFieldLabel, VmInput, VmSelect } from '@vm-web/ui';

import { ActionRunner } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { FormDialog, runDialogSave } from '../../../shared/ui/form-dialog';

@Component({
  selector: 'vm-remove-person-dialog',
  imports: [TranslocoPipe, VmField, VmFieldLabel, VmInput, VmSelect, FormDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  templateUrl: './remove-person-dialog.html',
})
export class RemovePersonDialog {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);

  readonly open = model(false);
  readonly membership = input.required<MembershipDetail>();
  readonly person = input<{ memberId: string; name: string; validFrom: string } | null>(null);
  readonly removed = output<MembershipDetail>();

  protected readonly to = signal('');
  protected readonly ownModelKey = signal('');
  protected readonly busy = signal(false);
  protected readonly singleModels = computed(() => this.membership().models.filter((m) => !m.isGroup));
  protected readonly valid = computed(() => !!this.person() && !!this.to() && this.to() >= (this.person()?.validFrom ?? ''));

  constructor() {
    effect(() => {
      if (!this.open()) return;
      untracked(() => {
        this.to.set(addDays(this.membership().today, -1) >= (this.person()?.validFrom ?? '') ? addDays(this.membership().today, -1) : this.membership().today);
        this.ownModelKey.set(this.singleModels()[0]?.key ?? '');
      });
    });
  }

  protected submit(): void {
    const person = this.person();
    if (!person || !this.valid() || this.busy()) return;
    const body = { memberId: person.memberId, to: this.to(), ownModelKey: this.ownModelKey() || null };
    void runDialogSave({ busy: this.busy, open: this.open }, async () => {
      const done = await this.actions.runOnce(() => this.api.post(apiUrl('memberships', 'removePerson', { membershipId: this.membership().id }), body, membershipDetailSchema), {
        success: { key: 'members.membership.removed', params: { name: person.name } },
      });
      if (done) this.removed.emit(done.value);
      return !!done;
    });
  }
}
