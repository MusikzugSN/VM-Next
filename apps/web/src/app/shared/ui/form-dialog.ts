import { ChangeDetectionStrategy, Component, effect, input, model, output, viewChild } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';

import { VmButton, VmDialogImports } from '@vm-web/ui';
import { FormProblems } from './form-problems';
import { RequiredHint } from './required-hint';

let nextId = 0;

@Component({
  selector: 'vm-form-dialog',
  imports: [FormProblems, RequiredHint, TranslocoPipe, VmButton, VmDialogImports],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  templateUrl: './form-dialog.html',
})
export class FormDialog {
  readonly open = model(false);
  readonly titleKey = input.required<string>();
  readonly titleParams = input<Record<string, unknown>>({});
  readonly descriptionKey = input<string | null>(null);
  readonly submitKey = input<string | null>('common.actions.save');
  readonly canSubmit = input(true);
  readonly problemKey = input('common.formIncomplete');
  readonly changed = input(true);
  readonly busy = input(false);
  readonly width = input<string | undefined>(undefined);
  readonly submitted = output<void>();

  protected readonly formId = `vm-form-dialog-${++nextId}`;
  private readonly problems = viewChild(FormProblems);

  constructor() {
    effect(() => {
      this.open();
      this.problems()?.clear();
    });
  }

  revealProblems(): void {
    this.problems()?.reveal();
  }

  protected submit(event: Event): void {
    event.preventDefault();
    if (this.canSubmit() && !this.busy()) this.submitted.emit();
  }
}

export async function runDialogSave(state: { busy: { set(v: boolean): void }; open: { set(v: boolean): void } }, save: () => Promise<boolean>): Promise<void> {
  state.busy.set(true);
  try {
    if (await save()) state.open.set(false);
  } finally {
    state.busy.set(false);
  }
}
