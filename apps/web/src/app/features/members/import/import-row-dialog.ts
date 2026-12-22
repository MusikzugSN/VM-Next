import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, model, output, signal } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { apiUrl, IMPORT_DATE_FIELDS, IMPORT_PERSON_FIELD, importPreviewResponseSchema, type ImportPreviewResponse, type ImportRow } from '@vm-web/shared';
import { VmField, VmFieldError, VmFieldLabel, VmInput } from '@vm-web/ui';

import { ActionRunner } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { focusFirstInvalid } from '../../../core/util/focus-invalid';
import { FormDialog } from '../../../shared/ui/form-dialog';
import { editableFields, importFieldKey } from './import-fields';

@Component({
  selector: 'vm-import-row-dialog',
  imports: [FormDialog, TranslocoPipe, VmField, VmFieldError, VmFieldLabel, VmInput],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './import-row-dialog.html',
})
export class ImportRowDialog {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);
  private readonly focusInvalid = focusFirstInvalid();

  readonly runId = input.required<string>();
  readonly row = input.required<ImportRow>();
  readonly targetNames = input<Record<string, string>>({});
  readonly open = model(false);
  readonly saved = output<ImportPreviewResponse>();

  private readonly opened = computed(() => ({ open: this.open(), row: this.row() }));
  protected readonly busy = signal(false);
  protected readonly fieldKey = importFieldKey;
  protected readonly current = linkedSignal({ source: this.opened, computation: ({ row }) => row });
  protected readonly fields = computed(() => editableFields(this.current()));
  protected readonly values = linkedSignal({
    source: this.opened,
    computation: ({ row }): Record<string, string> => Object.fromEntries(editableFields(row).map((field) => [field, row.values[field] ?? ''])),
  });
  protected readonly rowErrors = computed(() => this.current().errors.filter((e) => e.field === IMPORT_PERSON_FIELD));

  protected isDate(field: string): boolean {
    return (IMPORT_DATE_FIELDS as readonly string[]).includes(field);
  }

  protected error(field: string): ImportRow['errors'][number] | undefined {
    return this.current().errors.find((e) => e.field === field);
  }

  protected describedBy(field: string): string | null {
    const ids = [this.error(field) ? `import-error-${field}` : null, this.isDate(field) ? `import-hint-${field}` : null].filter(Boolean);
    return ids.length ? ids.join(' ') : null;
  }

  protected set(field: string, value: string): void {
    this.values.update((v) => ({ ...v, [field]: value }));
  }

  protected async save(): Promise<void> {
    const rowId = this.row().id;
    const values = Object.fromEntries(Object.entries(this.values()).map(([field, value]) => [field, value.trim() || null]));
    const done = await this.actions.runOnce(() => this.api.post(apiUrl('memberImport', 'resolveRow', { runId: this.runId() }), { action: 'edit', rowId, values }, importPreviewResponseSchema), { busy: this.busy });
    if (!done) return;
    this.saved.emit(done.value);
    const updated = done.value.rows.find((r) => r.id === rowId);
    if (!updated?.errors.length) {
      this.open.set(false);
      return;
    }
    this.current.set(updated);
    this.focusInvalid(document.querySelector('[role="dialog"]') ?? document);
  }
}
