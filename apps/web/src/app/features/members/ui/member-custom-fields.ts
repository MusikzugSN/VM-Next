import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import type { MemberField } from '@vm-web/shared';
import { VmCard, VmCheckbox, VmFieldError, VmInput, VmSelect } from '@vm-web/ui';

import type { CustomFieldInput } from './custom-field-input';

@Component({
  selector: 'vm-member-custom-fields',
  imports: [TranslocoPipe, VmCard, VmCheckbox, VmFieldError, VmInput, VmSelect],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  templateUrl: './member-custom-fields.html',
})
export class MemberCustomFields {
  readonly fields = input.required<readonly MemberField[]>();
  readonly values = model.required<CustomFieldInput>();
  readonly errors = input<Record<string, string>>({});
  readonly readonly = input(false);
  readonly markMissing = input(false);
  readonly idPrefix = input('cf');

  protected set(field: MemberField, value: string | boolean): void {
    this.values.update((current) => ({ ...current, [field.id]: value }));
  }

  protected toggle(field: MemberField, optionId: string, checked: boolean): void {
    const current = this.values()[field.id];
    const list = Array.isArray(current) ? current : [];
    this.values.update((values) => ({ ...values, [field.id]: checked ? [...list, optionId] : list.filter((id) => id !== optionId) }));
  }

  protected has(field: MemberField, optionId: string): boolean {
    const current = this.values()[field.id];
    return Array.isArray(current) && current.includes(optionId);
  }

  protected text(field: MemberField): string {
    const current = this.values()[field.id];
    return typeof current === 'string' ? current : '';
  }

  protected error(field: MemberField): string | undefined {
    return this.errors()[`customFields/${field.id}`];
  }

  protected missing(field: MemberField): boolean {
    if (!this.markMissing() || !field.required || field.type === 'boolean') return false;
    const value = this.values()[field.id];
    return field.type === 'multiselect' ? !Array.isArray(value) || value.length === 0 : typeof value !== 'string' || !value.trim();
  }
}
