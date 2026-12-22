import { ChangeDetectionStrategy, Component, computed, effect, inject, input, model, output, signal, untracked } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon } from '@ng-icons/core';
import { apiUrl, RECEIPT_ACCEPT, RECEIPT_FILE_FIELD, RECEIPT_MAX_FILES, uploadReceiptsResponseSchema, type Ref } from '@vm-web/shared';
import { VmField, VmFieldError, VmFieldLabel, VmIconButton, VmSelect } from '@vm-web/ui';

import { AccountingCountStore } from '../../../core/accounting/accounting-count.store';
import { ActionRunner } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { isApiProblem } from '../../../core/api/api-problem';
import { withQuery } from '../../../core/api/urls';
import { FormDialog, runDialogSave } from '../../../shared/ui/form-dialog';

@Component({
  selector: 'vm-upload-receipts-dialog',
  imports: [TranslocoPipe, NgIcon, VmField, VmFieldError, VmFieldLabel, VmIconButton, VmSelect, FormDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  templateUrl: './upload-receipts-dialog.html',
})
export class UploadReceiptsDialog {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);
  private readonly counts = inject(AccountingCountStore);

  readonly open = model(false);
  readonly ensembles = input.required<readonly Ref[]>();
  readonly preferred = input<string | null>(null);
  readonly uploaded = output<string[]>();

  protected readonly accept = RECEIPT_ACCEPT;
  protected readonly max = RECEIPT_MAX_FILES;
  protected readonly ensembleId = signal('');
  protected readonly files = signal<File[]>([]);
  protected readonly problems = signal<Record<string, string>>({});
  protected readonly dragging = signal(false);
  protected readonly busy = signal(false);
  protected readonly tooMany = computed(() => this.files().length > this.max);

  constructor() {
    effect(() => {
      if (!this.open()) return;
      const [ensembles, preferred] = [this.ensembles(), this.preferred()];
      untracked(() => {
        this.files.set([]);
        this.problems.set({});
        this.ensembleId.set(ensembles.find((ensemble) => ensemble.id === preferred)?.id ?? (ensembles.length === 1 ? ensembles[0].id : ''));
      });
    });
  }

  protected pick(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.add([...(input.files ?? [])]);
    input.value = '';
  }

  protected drop(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(false);
    this.add([...(event.dataTransfer?.files ?? [])]);
  }

  protected dragOver(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(true);
  }

  protected remove(index: number): void {
    this.files.update((files) => files.filter((_, i) => i !== index));
    this.problems.set({});
  }

  protected submit(): void {
    const form = new FormData();
    for (const file of this.files()) form.append(RECEIPT_FILE_FIELD, file, file.name);
    const url = withQuery(apiUrl('accounting', 'uploadReceipts'), { ensembleId: this.ensembleId() });
    void runDialogSave({ busy: this.busy, open: this.open }, async () => {
      const done = await this.actions.runOnce(() => this.api.uploadWithProgress(url, form, uploadReceiptsResponseSchema, () => undefined), {
        success: { key: 'accounting.receipts.uploaded' },
        onProblem: (problem) => this.showProblems(problem),
      });
      if (!done) return false;
      this.counts.refresh();
      this.uploaded.emit(done.value.ids);
      return true;
    });
  }

  private add(files: File[]): void {
    this.files.update((current) => [...current, ...files]);
    this.problems.set({});
  }

  private showProblems(problem: unknown): boolean {
    const problems = isApiProblem(problem) ? problem.fieldErrors('/files') : {};
    this.problems.set(problems);
    return Object.keys(problems).length > 0;
  }
}
