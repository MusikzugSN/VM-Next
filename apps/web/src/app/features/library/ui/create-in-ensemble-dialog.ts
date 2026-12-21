import { SHORT_NAME_MAX } from '@vm-web/shared';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, model, signal, untracked } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import type { Ref } from '@vm-web/shared';
import { VmField, VmFieldError, VmFieldLabel, VmInput, VmSelect } from '@vm-web/ui';

import { ActionRunner } from '../../../core/actions/action-runner';
import { FormDialog, runDialogSave } from '../../../shared/ui/form-dialog';
import { nameProblemCode } from '../../../shared/ui/name-dialog';
import { TreeLabelPipe } from '../../../shared/ui/tree-label.pipe';
import { ToggleField } from '../../../shared/ui/toggle-field';

let nextId = 0;

export interface CreateInEnsemble {
  ensembleId: string;
  name: string;
  show: boolean;
  date: string;
}
@Component({
  selector: 'vm-create-in-ensemble-dialog',
  imports: [VmField, VmFieldError, VmFieldLabel, ToggleField, TreeLabelPipe, TranslocoPipe, VmInput, VmSelect, FormDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  templateUrl: './create-in-ensemble-dialog.html',
})
export class CreateInEnsembleDialog {
  private readonly actions = inject(ActionRunner);

  readonly open = model(false);
  readonly titleKey = input.required<string>();
  readonly ensembles = input.required<readonly Ref[]>();
  readonly withDate = input(false);
  readonly save = input.required<(value: CreateInEnsemble) => Promise<boolean>>();

  protected readonly max = SHORT_NAME_MAX;
  protected readonly name = signal('');
  protected readonly date = signal('');
  protected readonly ensembleId = signal('');
  protected readonly show = signal(false);
  protected readonly busy = signal(false);
  protected readonly nameProblem = signal<string | null>(null);
  protected readonly nameErrorId = `vm-create-in-ensemble-name-error-${++nextId}`;
  protected readonly valid = computed(() => !!this.name().trim() && !!this.ensembleId() && (!this.withDate() || !!this.date()));

  constructor() {
    effect(() => {
      if (!this.open()) return;
      untracked(() => {
        this.name.set('');
        this.nameProblem.set(null);
        this.date.set('');
        this.show.set(false);
        this.ensembleId.set(this.ensembles()[0]?.id ?? '');
      });
    });
  }

  protected submit(): void {
    if (!this.valid() || this.busy()) return;
    const value = { ensembleId: this.ensembleId(), name: this.name().trim(), show: this.show(), date: this.date() };
    void runDialogSave({ busy: this.busy, open: this.open }, () => this.actions.withFieldProblems((problem) => this.showNameProblem(problem), () => this.save()(value)));
  }

  protected editName(value: string): void {
    this.name.set(value);
    this.nameProblem.set(null);
  }

  private showNameProblem(problem: unknown): boolean {
    const code = nameProblemCode(problem);
    if (code) this.nameProblem.set(code);
    return !!code;
  }
}
