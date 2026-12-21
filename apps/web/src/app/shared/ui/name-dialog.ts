import { SHORT_NAME_MAX } from '@vm-web/shared';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, model, signal, untracked } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { VmField, VmFieldError, VmFieldLabel, VmInput } from '@vm-web/ui';

import { ActionRunner } from '../../core/actions/action-runner';
import { isApiProblem } from '../../core/api/api-problem';
import { FormDialog, runDialogSave } from './form-dialog';

let nextId = 0;

export function nameProblemCode(problem: unknown): string | null {
  if (!isApiProblem(problem)) return null;
  if (problem.code === 'name-taken') return 'name_taken';
  return problem.fieldErrors()['name'] ?? null;
}

@Component({
  selector: 'vm-name-dialog',
  imports: [VmField, VmFieldError, VmFieldLabel, TranslocoPipe, VmInput, FormDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  templateUrl: './name-dialog.html',
})
export class NameDialog {
  private readonly actions = inject(ActionRunner);

  readonly open = model(false);
  readonly titleKey = input.required<string>();
  readonly titleParams = input<Record<string, unknown>>({});
  readonly labelKey = input.required<string>();
  readonly submitKey = input('common.actions.create');
  readonly initial = input('');
  readonly save = input.required<(name: string) => Promise<boolean>>();

  protected readonly max = SHORT_NAME_MAX;
  protected readonly errorId = `vm-name-dialog-error-${++nextId}`;
  protected readonly name = signal('');
  protected readonly busy = signal(false);
  protected readonly problem = signal<string | null>(null);
  protected readonly changed = computed(() => !this.initial() || this.name().trim() !== this.initial());

  constructor() {
    effect(() => {
      if (!this.open()) return;
      untracked(() => {
        this.name.set(this.initial());
        this.problem.set(null);
      });
    });
  }

  protected edit(value: string): void {
    this.name.set(value);
    if (this.problem()) this.problem.set(value.trim() ? null : 'required');
  }

  protected submit(): void {
    const name = this.name().trim();
    if (this.busy()) return;
    if (!name) {
      this.problem.set('required');
      return;
    }
    void runDialogSave({ busy: this.busy, open: this.open }, () => this.actions.withFieldProblems((problem) => this.showProblem(problem), () => this.save()(name)));
  }

  private showProblem(problem: unknown): boolean {
    const code = nameProblemCode(problem);
    if (code) this.problem.set(code);
    return !!code;
  }
}
