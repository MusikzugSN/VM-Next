import { ChangeDetectionStrategy, Component, computed, effect, inject, input, model, output, signal, untracked } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import {
  apiUrl,
  createImportFieldsResponseSchema,
  customFieldTypeSchema,
  MEMBER_FIELD_LIMITS,
  SHORT_NAME_MAX,
  type CreateImportFieldsResponse,
  type CustomFieldType,
  type ImportMappingResponse,
} from '@vm-web/shared';
import { VmButton, VmCheckbox, VmField, VmFieldError, VmFieldLabel, VmInput, VmSelect, VmTextarea } from '@vm-web/ui';

import { ActionRunner } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { isApiProblem } from '../../../core/api/api-problem';
import { FormDialog } from '../../../shared/ui/form-dialog';

type Column = ImportMappingResponse['columns'][number];

export interface ImportFieldDraft {
  index: number;
  header: string;
  selected: boolean;
  name: string;
  type: CustomFieldType;
  purpose: string;
}

export function draftsOf(columns: readonly Column[]): ImportFieldDraft[] {
  return columns.map((c) => ({ index: c.index, header: c.header, selected: true, name: c.header.trim().slice(0, SHORT_NAME_MAX), type: c.suggestedType, purpose: '' }));
}

export function errorsByColumn(sent: readonly ImportFieldDraft[], errors: readonly { path: string; code: string }[]): Record<number, Record<string, string>> {
  const result: Record<number, Record<string, string>> = {};
  for (const { path, code } of errors) {
    const match = /^\/body\/fields\/(\d+)\/(\w+)/.exec(path);
    const draft = match ? sent[Number(match[1])] : undefined;
    if (!match || !draft) continue;
    result[draft.index] = { ...result[draft.index], [match[2]]: code };
  }
  return result;
}

@Component({
  selector: 'vm-import-fields-dialog',
  imports: [TranslocoPipe, FormDialog, VmButton, VmCheckbox, VmField, VmFieldError, VmFieldLabel, VmInput, VmSelect, VmTextarea],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  templateUrl: './import-fields-dialog.html',
})
export class ImportFieldsDialog {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);

  readonly open = model(false);
  readonly runId = input.required<string>();
  readonly columns = input.required<readonly Column[]>();
  readonly created = output<CreateImportFieldsResponse>();

  protected readonly max = SHORT_NAME_MAX;
  protected readonly purposeLimits = MEMBER_FIELD_LIMITS.purpose;
  protected readonly types = customFieldTypeSchema.options;
  protected readonly drafts = signal<ImportFieldDraft[]>([]);
  protected readonly errors = signal<Record<number, Record<string, string>>>({});
  protected readonly busy = signal(false);
  protected readonly selected = computed(() => this.drafts().filter((d) => d.selected));
  protected readonly valid = computed(() => this.selected().length > 0 && this.selected().every((d) => !!d.name.trim() && d.purpose.trim().length >= this.purposeLimits.min));

  constructor() {
    effect(() => {
      if (!this.open()) return;
      const columns = this.columns();
      untracked(() => {
        this.drafts.set(draftsOf(columns));
        this.errors.set({});
      });
    });
  }

  protected patch(index: number, patch: Partial<ImportFieldDraft>): void {
    this.drafts.update((list) => list.map((d) => (d.index === index ? { ...d, ...patch } : d)));
  }

  protected purposeForAll(purpose: string): void {
    this.drafts.update((list) => list.map((d) => (d.selected ? { ...d, purpose } : d)));
  }

  protected async submit(): Promise<void> {
    if (!this.valid() || this.busy()) return;
    const sent = this.selected();
    const body = { fields: sent.map((d) => ({ index: d.index, name: d.name.trim(), type: d.type, purpose: d.purpose.trim() })) };
    this.errors.set({});
    const done = await this.actions.runOnce(() => this.api.post(apiUrl('memberImport', 'createFields', { runId: this.runId() }), body, createImportFieldsResponseSchema), {
      busy: this.busy,
      success: { key: 'members.import.createFields.created', params: { count: sent.length } },
      onProblem: (problem) => {
        if (!isApiProblem(problem) || problem.code !== 'validation-failed') return false;
        this.errors.set(errorsByColumn(sent, problem.errors));
        return true;
      },
    });
    if (!done) return;
    this.created.emit(done.value);
    this.open.set(false);
  }
}
