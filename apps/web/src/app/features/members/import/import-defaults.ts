import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, output, signal } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { apiUrl, IMPORT_GAPS, importPreviewResponseSchema, type ImportDefaults, type ImportGap, type ImportPreviewResponse } from '@vm-web/shared';
import { VmCard, VmFieldError, VmInput, VmSelect } from '@vm-web/ui';
import { finalize, from, of, switchMap, tap, type Observable } from 'rxjs';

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

  private readonly defaults = linkedSignal<ImportDefaults>(() => this.preview().defaults);
  private lastRequest: Promise<void> | null = null;
  protected readonly busy = signal(false);
  protected readonly dateProblem = signal(false);
  protected readonly rows = computed<GapRow[]>(() => {
    const { gaps, defaults, defaultOptions } = this.preview();
    const values: Record<ImportGap, string> = { membership: defaults.modelKey ?? '', ensemble: defaults.ensembleIds[0] ?? '', entryDate: defaults.entryDate ?? '', status: defaults.statusKey ?? '' };
    const options = { membership: defaultOptions.models, ensemble: defaultOptions.ensembles, entryDate: [], status: defaultOptions.statuses };
    return IMPORT_GAPS.filter((gap) => gaps[gap] > 0 || values[gap]).map((gap) => ({ gap, count: gaps[gap], value: values[gap], options: options[gap] }));
  });

  protected setEntryDate(value: string): void {
    this.dateProblem.set(false);
    if (value && value < EARLIEST_ENTRY_DATE) return;
    if (value !== (this.defaults().entryDate ?? '')) this.set('entryDate', value);
  }

  protected resetIncompleteDate(input: HTMLInputElement, saved: string): void {
    if (input.value && input.value < EARLIEST_ENTRY_DATE) input.value = saved;
  }

  protected set(gap: ImportGap, value: string): void {
    if (gap === 'membership') void this.save({ modelKey: value || null });
    else if (gap === 'ensemble') void this.save({ ensembleIds: value ? [value] : [] });
    else if (gap === 'status') void this.save({ statusKey: value || null });
    else void this.save({ entryDate: value || null });
  }

  private async save(change: Partial<ImportDefaults>): Promise<void> {
    const done = await this.actions.runOnce(() => this.sendInTurn(change), {
      busy: this.busy,
      onProblem: (problem) => {
        const future = isApiProblem(problem) && problem.errors.some((e) => e.path === '/body/entryDate');
        if (future) this.dateProblem.set(true);
        return future;
      },
    });
    if (done) this.changed.emit(done.value);
  }

  private sendInTurn(change: Partial<ImportDefaults>): Observable<ImportPreviewResponse> {
    const previous = this.lastRequest;
    let release: () => void = () => undefined;
    const own = new Promise<void>((resolve) => (release = resolve));
    this.lastRequest = own;
    return (previous ? from(previous) : of(undefined)).pipe(
      switchMap(() => this.api.post(apiUrl('memberImport', 'setDefaults', { runId: this.preview().runId }), { ...this.defaults(), ...change }, importPreviewResponseSchema)),
      tap((preview) => this.defaults.set(preview.defaults)),
      finalize(() => {
        if (this.lastRequest === own) this.lastRequest = null;
        release();
      }),
    );
  }
}
