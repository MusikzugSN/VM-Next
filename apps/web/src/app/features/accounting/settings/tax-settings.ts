import { ChangeDetectionStrategy, Component, computed, effect, inject, input, untracked } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { apiUrl, euroInput, type TaxSettings } from '@vm-web/shared';
import { VmCard, VmField, VmFieldError, VmFieldLabel, VmInput } from '@vm-web/ui';

import { ApiClient } from '../../../core/api/api-client';
import { autoSave } from '../../../core/forms/auto-save';
import { AutoSaveForm } from '../../../shared/ui/auto-save-form';
import { SaveState } from '../../../shared/ui/save-state';
import { ToggleField } from '../../../shared/ui/toggle-field';
import { centsOf } from '../ui/amount';

interface TaxDraft {
  smallBusiness: boolean;
  limit: string;
  warn: string;
}

@Component({
  selector: 'vm-tax-settings',
  imports: [TranslocoPipe, VmCard, VmField, VmFieldError, VmFieldLabel, VmInput, AutoSaveForm, SaveState, ToggleField],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  templateUrl: './tax-settings.html',
})
export class TaxSettingsCard {
  private readonly api = inject(ApiClient);

  readonly tax = input.required<TaxSettings>();

  protected readonly form = autoSave({
    initial: { smallBusiness: true, limit: '', warn: '' } as TaxDraft,
    body: (draft): TaxSettings | null => (Object.keys(problemsOf(draft)).length ? null : { smallBusiness: draft.smallBusiness, businessLimitCents: centsOf(draft.limit) ?? 0, businessWarnCents: centsOf(draft.warn) ?? 0 }),
    save: (body) => this.api.postVoid(apiUrl('accounting', 'updateTaxSettings'), body),
  });
  protected readonly errors = computed<Record<string, string>>(() => (this.form.status() === 'invalid' ? { ...this.form.fieldErrors(), ...problemsOf(this.form.draft()) } : {}));

  constructor() {
    effect(() => {
      const { smallBusiness, businessLimitCents, businessWarnCents } = this.tax();
      untracked(() => this.form.load({ smallBusiness, limit: euroInput(businessLimitCents), warn: euroInput(businessWarnCents) }));
    });
  }

  protected set(change: Partial<TaxDraft>, timing: 'later' | 'now' = 'later'): void {
    this.form.update((draft) => ({ ...draft, ...change }), timing);
  }
}

function problemsOf({ limit, warn }: TaxDraft): Record<string, string> {
  const problems: Record<string, string> = {};
  const [limitCents, warnCents] = [centsOf(limit), centsOf(warn)];
  if (limitCents === null || limitCents < 0) problems['businessLimitCents'] = 'format';
  if (warnCents === null || warnCents < 0) problems['businessWarnCents'] = 'format';
  else if (limitCents !== null && warnCents > limitCents) problems['businessWarnCents'] = 'above_limit';
  return problems;
}
