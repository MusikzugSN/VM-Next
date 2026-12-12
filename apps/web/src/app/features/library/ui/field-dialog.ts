import { ChangeDetectionStrategy, Component, computed, effect, input, model, signal, untracked } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { customFieldTypeSchema, MEMBER_FIELD_LIMITS, SHORT_NAME_MAX, type CustomFieldType, type FieldDefinition } from '@vm-web/shared';
import { VmField, VmFieldLabel, VmInput, VmSelect, VmTextarea } from '@vm-web/ui';

import { FormDialog, runDialogSave } from '../../../shared/ui/form-dialog';
import { ToggleField } from '../../../shared/ui/toggle-field';
import { draftFromField, emptyDraft, optionsFromText, type FieldDraft } from './field-draft';

export interface FieldDialogValue {
  name: string;
  type: CustomFieldType;
  required: boolean;
  options: { id?: string; label: string }[];
  purpose?: string;
}

@Component({
  selector: 'vm-field-dialog',
  imports: [VmField, VmFieldLabel, ToggleField, TranslocoPipe, VmInput, VmSelect, VmTextarea, FormDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  templateUrl: './field-dialog.html',
})
export class FieldDialog {
  readonly open = model(false);
  readonly field = input<(FieldDefinition & { purpose?: string }) | null>(null);
  readonly kind = input<'score' | 'member'>('score');
  readonly save = input.required<(value: FieldDialogValue) => Promise<boolean>>();

  protected readonly max = SHORT_NAME_MAX;
  protected readonly purposeLimits = MEMBER_FIELD_LIMITS.purpose;
  protected readonly types = customFieldTypeSchema.options;
  protected readonly draft = signal<FieldDraft>(emptyDraft());
  protected readonly busy = signal(false);
  protected readonly needsOptions = computed(() => this.draft().type === 'select' || this.draft().type === 'multiselect');
  protected readonly purposeValid = computed(() => this.kind() !== 'member' || this.draft().purpose.trim().length >= MEMBER_FIELD_LIMITS.purpose.min);
  protected readonly valid = computed(() => !!this.draft().name.trim() && this.purposeValid() && (!this.needsOptions() || optionsFromText(this.draft().options, []).length > 0));

  constructor() {
    effect(() => {
      if (!this.open()) return;
      const field = this.field();
      untracked(() => this.draft.set(field ? draftFromField(field) : emptyDraft()));
    });
  }

  protected patch(patch: Partial<FieldDraft>): void {
    this.draft.update((current) => ({ ...current, ...patch }));
  }

  protected submit(): void {
    if (!this.valid() || this.busy()) return;
    const d = this.draft();
    const options = this.needsOptions() ? optionsFromText(d.options, this.field()?.options ?? []) : [];
    const purpose = this.kind() === 'member' ? { purpose: d.purpose.trim() } : {};
    void runDialogSave({ busy: this.busy, open: this.open }, () => this.save()({ name: d.name.trim(), type: d.type, required: d.required, options, ...purpose }));
  }
}
