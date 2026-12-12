import { ChangeDetectionStrategy, Component, computed, effect, inject, input, model, output, signal, untracked } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { apiUrl, membershipDetailSchema, type MembershipDetail } from '@vm-web/shared';

import { ActionRunner } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { FormDialog, runDialogSave } from '../../../shared/ui/form-dialog';

@Component({
  selector: 'vm-payer-dialog',
  imports: [TranslocoPipe, FormDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  templateUrl: './payer-dialog.html',
})
export class PayerDialog {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);

  readonly open = model(false);
  readonly membership = input.required<MembershipDetail>();
  readonly changed = output<MembershipDetail>();

  protected readonly choice = signal('');
  protected readonly busy = signal(false);
  protected readonly options = computed(() => this.membership().payerOptions.flatMap((o) => (o.id ? [{ ...o, id: o.id, value: `${o.kind}:${o.id}` }] : [])));
  protected readonly valid = computed(() => this.options().some((o) => o.value === this.choice()));

  constructor() {
    effect(() => {
      if (!this.open()) return;
      untracked(() => {
        const payer = this.membership().payer;
        this.choice.set(payer?.id ? `${payer.kind}:${payer.id}` : '');
      });
    });
  }

  protected submit(): void {
    const option = this.options().find((o) => o.value === this.choice());
    if (!option || this.busy()) return;
    void runDialogSave({ busy: this.busy, open: this.open }, async () => {
      const done = await this.actions.runOnce(
        () => this.api.post(apiUrl('memberships', 'setPayer', { membershipId: this.membership().id }), { kind: option.kind, id: option.id }, membershipDetailSchema),
        { success: { key: 'members.membership.payerSaved' } },
      );
      if (done) this.changed.emit(done.value);
      return !!done;
    });
  }
}
