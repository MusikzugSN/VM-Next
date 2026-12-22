import { ChangeDetectionStrategy, Component, computed, effect, inject, input, model, output, signal, untracked } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { addDays, apiUrl, createdResponseSchema, ENTRY_TEXT_MAX, type AccountingOptionsResponse, type EntryDetailsResponse } from '@vm-web/shared';
import { VmField, VmFieldError, VmFieldLabel, VmInput } from '@vm-web/ui';

import { ActionRunner } from '../../../core/actions/action-runner';
import { fieldProblemHandler } from '../../../core/actions/field-problem-handler';
import { ApiClient } from '../../../core/api/api-client';
import { FormDialog, runDialogSave } from '../../../shared/ui/form-dialog';

@Component({
  selector: 'vm-reverse-dialog',
  imports: [TranslocoPipe, VmField, VmFieldError, VmFieldLabel, VmInput, FormDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  templateUrl: './reverse-dialog.html',
})
export class ReverseDialog {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);

  readonly open = model(false);
  readonly entry = input.required<EntryDetailsResponse>();
  readonly options = input.required<AccountingOptionsResponse>();
  readonly reversed = output<string>();

  protected readonly textMax = ENTRY_TEXT_MAX;
  protected readonly bookedOn = signal('');
  protected readonly reason = signal('');
  protected readonly busy = signal(false);
  protected readonly errors = signal<Record<string, string>>({});
  protected readonly firstDay = computed(() => {
    const [closed, bookedOn] = [this.options().closedThrough, this.entry().bookedOn];
    return closed && closed >= bookedOn ? addDays(closed, 1) : bookedOn;
  });
  protected readonly valid = computed(() => !!this.reason().trim() && this.bookedOn() >= this.firstDay() && this.bookedOn() <= this.options().today);

  constructor() {
    effect(() => {
      if (!this.open()) return;
      untracked(() => {
        this.bookedOn.set(this.options().today);
        this.reason.set('');
        this.errors.set({});
      });
    });
  }

  protected submit(): void {
    const body = { bookedOn: this.bookedOn(), reason: this.reason().trim() };
    void runDialogSave({ busy: this.busy, open: this.open }, async () => {
      const done = await this.actions.runOnce(() => this.api.post(apiUrl('accounting', 'reverseEntry', { entryId: this.entry().id }), body, createdResponseSchema), {
        success: { key: 'accounting.reverse.done', params: { number: this.entry().number } },
        onProblem: fieldProblemHandler(this.errors, () => undefined),
      });
      if (done) this.reversed.emit(done.value.id);
      return !!done;
    });
  }
}
