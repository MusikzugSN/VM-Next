import { ChangeDetectionStrategy, Component, computed, effect, inject, input, model, output, signal, untracked } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { apiUrl } from '@vm-web/shared';
import { VmField, VmFieldLabel, VmInput } from '@vm-web/ui';

import { ActionRunner } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { FormDialog, runDialogSave } from '../../../shared/ui/form-dialog';

const normalized = (value: string) => value.trim().replace(/\s+/g, ' ').toLocaleLowerCase('de');

@Component({
  selector: 'vm-delete-member-dialog',
  imports: [TranslocoPipe, VmField, VmFieldLabel, VmInput, FormDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  templateUrl: './delete-member-dialog.html',
})
export class DeleteMemberDialog {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);

  readonly open = model(false);
  readonly memberId = input.required<string>();
  readonly name = input.required<string>();
  readonly deleted = output<void>();

  protected readonly typed = signal('');
  protected readonly busy = signal(false);
  protected readonly matches = computed(() => normalized(this.typed()) === normalized(this.name()));

  constructor() {
    effect(() => {
      if (this.open()) untracked(() => this.typed.set(''));
    });
  }

  protected submit(): void {
    if (!this.matches() || this.busy()) return;
    void runDialogSave({ busy: this.busy, open: this.open }, async () => {
      const done = await this.actions.runOnce(() => this.api.postVoid(apiUrl('members', 'delete', { memberId: this.memberId() }), { confirmName: this.typed().trim() }), {
        success: { key: 'members.delete.done', params: { name: this.name() } },
      });
      if (done) this.deleted.emit();
      return !!done;
    });
  }
}
