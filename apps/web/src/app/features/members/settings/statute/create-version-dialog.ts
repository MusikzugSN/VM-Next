import { ChangeDetectionStrategy, Component, computed, effect, input, model, signal, untracked } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { STATUTE_LIMITS } from '@vm-web/shared';

import { VmField, VmFieldLabel, VmInput } from '@vm-web/ui';

import { FormDialog, runDialogSave } from '../../../../shared/ui/form-dialog';

export interface NewStatuteVersion {
  validFrom: string;
  note: string | null;
}

@Component({
  selector: 'vm-create-version-dialog',
  imports: [TranslocoPipe, VmField, VmFieldLabel, VmInput, FormDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  templateUrl: './create-version-dialog.html',
})
export class CreateVersionDialog {
  readonly open = model(false);
  readonly minDate = input.required<string>();
  readonly save = input.required<(value: NewStatuteVersion) => Promise<boolean>>();

  protected readonly noteMax = STATUTE_LIMITS.note;
  protected readonly validFrom = signal('');
  protected readonly note = signal('');
  protected readonly busy = signal(false);
  protected readonly valid = computed(() => this.validFrom() >= this.minDate());

  constructor() {
    effect(() => {
      if (!this.open()) return;
      untracked(() => {
        this.validFrom.set('');
        this.note.set('');
      });
    });
  }

  protected submit(): void {
    if (!this.valid() || this.busy()) return;
    const value = { validFrom: this.validFrom(), note: this.note().trim() || null };
    void runDialogSave({ busy: this.busy, open: this.open }, () => this.save()(value));
  }
}
