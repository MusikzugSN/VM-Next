import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { apiUrl, IMPORT_GAPS, importPreviewResponseSchema, type ImportDefaults, type ImportGap, type ImportPreviewResponse } from '@vm-web/shared';
import { VmCard, VmFieldError, VmInput, VmSelect } from '@vm-web/ui';

import { ActionRunner } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { isApiProblem } from '../../../core/api/api-problem';
import { PluralPipe } from '../../../core/i18n/plural.pipe';

const EARLIEST_ENTRY_DATE = '1900-01-01';

interface GapRow {
  gap: ImportGap;
  count: number;
  value: string;
  options: ImportPreviewResponse['defaultOptions']['models'];
}

@Component({
  selector: 'vm-import-defaults',
  imports: [PluralPipe, TranslocoPipe, VmCard, VmFieldError, VmInput, VmSelect],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
  templateUrl: './import-defaults.html',
})
export class ImportDefaultsBox {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);

  readonly preview = input.required<ImportPreviewResponse>();
  readonly changed = output<ImportPreviewResponse>();

  protected readonly busy = signal(false);
  protected readonly dateProblem = signal(false);
  protected readonly rows = computed<GapRow[]>(() => {
    const { gaps, defaults, defaultOptions } = this.preview();
    const values: Record<ImportGap, string> = { membership: defaults.modelKey ?? '', ensemble: defaults.ensembleIds[0] ?? '', entryDate: defaults.entryDate ?? '', status: defaults.statusKey ?? '' };
    const options = { membership: defaultOptions.models, ensemble: defaultOptions.ensembles, entryDate: [], status: defaultOptions.statuses };
    return IMPORT_GAPS.filter((gap) => gaps[gap] > 0 || values[gap]).map((gap) => ({ gap, count: gaps[gap], value: values[gap], options: options[gap] }));
  });

  protected setEntryDate(value: string): void {
    if (value && value < EARLIEST_ENTRY_DATE) return;
    if (value !== (this.preview().defaults.entryDate ?? '')) this.set('entryDate', value);
  }

  protected resetIncompleteDate(input: HTMLInputElement, saved: string): void {
    if (input.value && input.value < EARLIEST_ENTRY_DATE) input.value = saved;
  }

  protected set(gap: ImportGap, value: string): void {
    const defaults: ImportDefaults = { ...this.preview().defaults };
    if (gap === 'membership') defaults.modelKey = value || null;
    else if (gap === 'ensemble') defaults.ensembleIds = value ? [value] : [];
    else if (gap === 'status') defaults.statusKey = value || null;
    else defaults.entryDate = value || null;
    void this.save(defaults);
  }

  private async save(defaults: ImportDefaults): Promise<void> {
    this.dateProblem.set(false);
    const done = await this.actions.runOnce(() => this.api.post(apiUrl('memberImport', 'setDefaults', { runId: this.preview().runId }), defaults, importPreviewResponseSchema), {
      busy: this.busy,
      onProblem: (problem) => {
        const future = isApiProblem(problem) && problem.errors.some((e) => e.path === '/body/entryDate');
        this.dateProblem.set(future);
        return future;
      },
    });
    if (done) this.changed.emit(done.value);
  }
}
