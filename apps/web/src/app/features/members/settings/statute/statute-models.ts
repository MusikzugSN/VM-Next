import { formatCurrency } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, input, LOCALE_ID, model } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucidePlus, lucideTrash2 } from '@ng-icons/lucide';
import { SHORT_NAME_MAX, STATUTE_LIMITS, type MembershipModel } from '@vm-web/shared';

import { VmBadge, VmButton, VmCheckbox, VmIconButton, VmInput, VmSelect, VmTable } from '@vm-web/ui';

import { dayMonthInput, euroInput, nextKey, parseDayMonth, parseEuroCents } from './statute-format';
import { withError } from './statute-errors';

@Component({
  selector: 'vm-statute-models',
  imports: [TranslocoPipe, NgIcon, VmBadge, VmButton, VmCheckbox, VmIconButton, VmInput, VmSelect, VmTable],
  viewProviders: [provideIcons({ lucidePlus, lucideTrash2 })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-3' },
  templateUrl: './statute-models.html',
})
export class StatuteModels {
  private readonly locale = inject(LOCALE_ID);

  readonly models = model.required<MembershipModel[]>();
  readonly previous = input<readonly MembershipModel[] | null>(null);
  readonly readonly = input(false);
  readonly invalid = input<ReadonlySet<string>>(new Set());
  readonly textErrors = model<ReadonlySet<string>>(new Set());

  protected readonly nameMax = SHORT_NAME_MAX;
  protected readonly groupMax = STATUTE_LIMITS.groupSize;
  protected readonly euroInput = euroInput;
  protected readonly dayMonthInput = dayMonthInput;

  protected canAdd(): boolean {
    return this.models().length < STATUTE_LIMITS.models;
  }

  protected hasError(index: number, field: string): boolean {
    const path = `models.${index}.${field}`;
    return this.invalid().has(path) || this.textErrors().has(path);
  }

  protected previousOf(item: MembershipModel): MembershipModel | null {
    return this.previous()?.find((p) => p.key === item.key) ?? null;
  }

  protected isNew(item: MembershipModel): boolean {
    return this.previous() !== null && this.previousOf(item) === null;
  }

  protected feeChanged(item: MembershipModel): boolean {
    const before = this.previousOf(item);
    return !!before && (before.annualFeeCents !== item.annualFeeCents || before.feeIsMinimum !== item.feeIsMinimum);
  }

  protected fee(cents: number | null): string {
    return cents === null ? '' : formatCurrency(cents / 100, this.locale, '€', 'EUR', '1.0-2');
  }

  protected patch(index: number, patch: Partial<MembershipModel>): void {
    this.models.update((list) => list.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  }

  protected setFee(index: number, text: string): void {
    const parsed = parseEuroCents(text);
    this.textErrors.update((errors) => withError(errors, `models.${index}.annualFeeCents`, !parsed.ok));
    if (parsed.ok) this.patch(index, { annualFeeCents: parsed.value });
  }

  protected setDue(index: number, text: string): void {
    const parsed = parseDayMonth(text);
    this.textErrors.update((errors) => withError(errors, `models.${index}.dueOn`, !parsed.ok));
    if (parsed.ok) this.patch(index, { dueOn: parsed.value });
  }

  protected setGroup(index: number, isGroup: boolean): void {
    this.patch(index, { group: isGroup ? { maxAdults: 2, maxChildren: 3 } : null });
  }

  protected setGroupLimit(index: number, field: 'maxAdults' | 'maxChildren', text: string): void {
    const group = this.models()[index]?.group;
    if (!group) return;
    const value = Number(text);
    const bad = text.trim() === '' || !Number.isInteger(value);
    this.textErrors.update((errors) => withError(errors, `models.${index}.group.${field}`, bad));
    if (!bad) this.patch(index, { group: { ...group, [field]: value } });
  }

  protected setUntilAge(index: number, text: string): void {
    const value = Number(text);
    const bad = text.trim() !== '' && (!Number.isInteger(value) || value < 1 || value > STATUTE_LIMITS.age);
    this.textErrors.update((errors) => withError(errors, `models.${index}.untilAge`, bad));
    if (!bad) this.patch(index, { untilAge: text.trim() === '' ? null : value });
  }

  protected successorName(key: string | null): string {
    return this.models().find((m) => m.key === key)?.name ?? '';
  }

  protected add(): void {
    const key = nextKey('model', this.models().map((m) => m.key));
    this.models.update((list) => [...list, { key, name: '', annualFeeCents: null, feeIsMinimum: false, dueOn: '01-01', group: null, untilAge: null, successorKey: null }]);
  }

  protected remove(index: number): void {
    const removed = this.models()[index]?.key;
    this.models.update((list) => list.filter((_, i) => i !== index).map((m) => (m.successorKey === removed ? { ...m, successorKey: null } : m)));
    this.textErrors.update((errors) => new Set([...errors].filter((path) => !path.startsWith('models.'))));
  }
}
