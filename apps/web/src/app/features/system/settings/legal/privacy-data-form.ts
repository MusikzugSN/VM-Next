import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import type { HostingOperator, LegalOperator, PrivacyData } from '@vm-web/shared';

import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideTriangleAlert } from '@ng-icons/lucide';

import { VmField, VmFieldError, VmFieldLabel, VmSelect } from '@vm-web/ui';

import { ToggleField } from '../../../../shared/ui/toggle-field';
import { LegalChoice, type LegalChoiceOption } from './legal-choice';
import { LegalField } from './legal-field';
import { COUNTRY_CODES, countryName, GERMAN_STATES, type FieldChange } from './legal-model';
import { RequiredHint } from '../../../../shared/ui/required-hint';

const OPERATORS: readonly LegalChoiceOption<LegalOperator>[] = [
  { value: 'self', labelKey: 'system.settings.legal.operator.self' },
  { value: 'provider', labelKey: 'system.settings.legal.operator.provider' },
];
const HOSTING_OPERATORS: readonly LegalChoiceOption<HostingOperator>[] = [
  { value: 'self', labelKey: 'system.settings.legal.hostingOperator.self' },
  { value: 'rented', labelKey: 'system.settings.legal.hostingOperator.rented' },
  { value: 'provider', labelKey: 'system.settings.legal.hostingOperator.provider' },
];
const YES_NO: readonly LegalChoiceOption<boolean>[] = [
  { value: true, labelKey: 'system.settings.legal.yes' },
  { value: false, labelKey: 'system.settings.legal.no' },
];

@Component({
  selector: 'vm-privacy-data-form',
  imports: [RequiredHint, TranslocoPipe, NgIcon, VmField, VmFieldError, VmFieldLabel, VmSelect, ToggleField, LegalChoice, LegalField],
  viewProviders: [provideIcons({ lucideTriangleAlert })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-6' },
  templateUrl: './privacy-data-form.html',
})
export class PrivacyDataForm {
  readonly data = input.required<PrivacyData>();
  readonly errors = input<Record<string, string>>({});
  readonly readonly = input(false);
  readonly fieldChange = output<FieldChange>();

  protected readonly services = ['hosting', 'identityServer'] as const;
  protected readonly operators = OPERATORS;
  protected readonly hostingOperators = HOSTING_OPERATORS;
  protected readonly yesNo = YES_NO;
  protected readonly states = GERMAN_STATES;
  protected readonly countries = COUNTRY_CODES.map((code) => ({ code, name: countryName(code) }));

  protected isExternal(operator: string | null): boolean {
    return operator === 'provider' || operator === 'rented';
  }

  protected err(path: string): string | undefined {
    return this.errors()[`privacyData/${path}`];
  }

  protected setValue(path: string, value: unknown): void {
    this.fieldChange.emit({ path, value });
  }

  protected setProvider(service: 'hosting' | 'identityServer', key: 'name' | 'address', value: string): void {
    if (this.data()[service].provider) this.setValue(`${service}.provider.${key}`, value);
    else this.setValue(`${service}.provider`, { name: null, address: null, [key]: value });
  }

  protected setDays(key: 'serverLogRetentionDays' | 'backupRetentionDays', value: string): void {
    this.setValue(key, value.trim() === '' ? null : Math.trunc(Number(value)));
  }
}
