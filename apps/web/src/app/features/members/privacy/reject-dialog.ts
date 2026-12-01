import { ChangeDetectionStrategy, Component, computed, effect, input, model, output, signal } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { CHANGE_LIMITS } from '@vm-web/shared';
import { VmField, VmFieldLabel, VmTextarea } from '@vm-web/ui';

import { FormDialog } from '../../../shared/ui/form-dialog';

@Component({
  selector: 'vm-reject-dialog',
  imports: [TranslocoPipe, VmField, VmFieldLabel, VmTextarea, FormDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './reject-dialog.html',
})
export class RejectDialog {
  readonly open = model(false);
  readonly name = input('');
  readonly busy = input(false);
  readonly rejected = output<string>();

  protected readonly max = CHANGE_LIMITS.reason;
  protected readonly reason = signal('');
  protected readonly valid = computed(() => !!this.reason().trim());

  constructor() {
    effect(() => {
      if (this.open()) this.reason.set('');
    });
  }

  protected submit(): void {
    if (this.valid()) this.rejected.emit(this.reason().trim());
  }
}
