import { ChangeDetectionStrategy, Component, computed, effect, inject, input, model, output, signal, untracked } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { apiUrl, QUESTION_MAX, type CashAuditResponse } from '@vm-web/shared';
import { VmField, VmFieldError, VmFieldLabel, VmInput, VmTextarea } from '@vm-web/ui';

import { ActionRunner } from '../../../core/actions/action-runner';
import { fieldProblemHandler } from '../../../core/actions/field-problem-handler';
import { ApiClient } from '../../../core/api/api-client';
import { FormDialog, runDialogSave } from '../../../shared/ui/form-dialog';

@Component({
  selector: 'vm-question-dialog',
  imports: [TranslocoPipe, VmField, VmFieldError, VmFieldLabel, VmInput, VmTextarea, FormDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  templateUrl: './question-dialog.html',
})
export class QuestionDialog {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);

  readonly open = model(false);
  readonly year = input.required<number>();
  readonly question = input<CashAuditResponse['questions'][number] | null>(null);
  readonly saved = output<void>();

  protected readonly textMax = QUESTION_MAX;
  protected readonly entryNumber = signal('');
  protected readonly text = signal('');
  protected readonly errors = signal<Record<string, string>>({});
  protected readonly busy = signal(false);
  protected readonly valid = computed(() => !!this.text().trim() && (!!this.question() || !!this.entryNumber().trim()));

  constructor() {
    effect(() => {
      if (!this.open()) return;
      untracked(() => {
        this.entryNumber.set('');
        this.text.set('');
        this.errors.set({});
      });
    });
  }

  protected setNumber(value: string): void {
    this.entryNumber.set(value);
    this.errors.set({});
  }

  protected submit(): void {
    const question = this.question();
    const text = this.text().trim();
    const url = question ? apiUrl('accounting', 'answerQuestion', { questionId: question.id }) : apiUrl('accounting', 'askQuestion');
    const body = question ? { text } : { year: this.year(), entryNumber: this.entryNumber().trim(), text };
    void runDialogSave({ busy: this.busy, open: this.open }, async () => {
      const done = await this.actions.runOnce(() => this.api.postVoid(url, body), {
        success: { key: question ? 'accounting.audit.answerSaved' : 'accounting.audit.questionSaved' },
        onProblem: fieldProblemHandler(this.errors, () => undefined),
      });
      if (done) this.saved.emit();
      return !!done;
    });
  }
}
