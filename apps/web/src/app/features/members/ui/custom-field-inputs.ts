import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import type { MemberField } from '@vm-web/shared';
import { VmCheckbox, VmFieldError, VmInput, VmSelect } from '@vm-web/ui';

import type { CustomFieldRaw } from './custom-field-draft';

@Component({
  selector: 'vm-custom-field-inputs',
  imports: [TranslocoPipe, VmCheckbox, VmFieldError, VmInput, VmSelect],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'grid gap-4 md:grid-cols-2' },
  templateUrl: './custom-field-inputs.html',
})
export class CustomFieldInputs {
  readonly fields = input.required<readonly MemberField[]>();
  readonly raw = model.required<CustomFieldRaw>();
  readonly errors = input<Record<string, string>>({});
  readonly disabled = input(false);

  protected set(fieldId: string, value: string | string[] | boolean): void {
    this.raw.update((r) => ({ ...r, [fieldId]: value }));
  }

  protected toggleOption(fieldId: string, optionId: string, on: boolean): void {
    const current = (this.raw()[fieldId] as string[] | undefined) ?? [];
    this.set(fieldId, on ? [...current.filter((id) => id !== optionId), optionId] : current.filter((id) => id !== optionId));
  }

  protected has(fieldId: string, optionId: string): boolean {
    const value = this.raw()[fieldId];
    return Array.isArray(value) && value.includes(optionId);
  }

  protected text(fieldId: string): string {
    const value = this.raw()[fieldId];
    return typeof value === 'string' ? value : '';
  }
}
