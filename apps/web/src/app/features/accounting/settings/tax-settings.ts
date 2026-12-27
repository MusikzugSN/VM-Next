import { ChangeDetectionStrategy, Component, computed, effect, inject, input, untracked } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { apiUrl, CLAIM_IBAN_DAYS, euroInput, MILEAGE_RATE_MAX_CENTS, type TaxSettings } from '@vm-web/shared';
import { VmCard, VmField, VmFieldError, VmFieldLabel, VmInput } from '@vm-web/ui';

import { ApiClient } from '../../../core/api/api-client';
import { autoSave } from '../../../core/forms/auto-save';
import { AutoSaveForm } from '../../../shared/ui/auto-save-form';
import { SaveState } from '../../../shared/ui/save-state';
import { ToggleField } from '../../../shared/ui/toggle-field';
import { centsOf } from '../ui/amount';
import { EuroPipe } from '../ui/euro.pipe';

interface TaxDraft {
  smallBusiness: boolean;
  limit: string;
  warn: string;
  mileageRate: string;
  claimIbanDays: string;
  claimMails: boolean;
}

@Component({
  selector: 'vm-tax-settings',
  imports: [TranslocoPipe, VmCard, VmField, VmFieldError, VmFieldLabel, VmInput, AutoSaveForm, EuroPipe, SaveState, ToggleField],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  templateUrl: './tax-settings.html',
})
export class TaxSettingsCard {
  private readonly api = inject(ApiClient);

  protected readonly rateMaxCents = MILEAGE_RATE_MAX_CENTS;
  protected readonly ibanDays = CLAIM_IBAN_DAYS;
  readonly tax = input.required<TaxSettings>();

  protected readonly form = autoSave({
    initial: { smallBusiness: true, limit: '', warn: '', mileageRate: '', claimIbanDays: '', claimMails: true } as TaxDraft,
    body: (draft): TaxSettings | null => (Object.keys(problemsOf(draft)).length ? null : { smallBusiness: draft.smallBusiness, businessLimitCents: centsOf(draft.limit) ?? 0, businessWarnCents: centsOf(draft.warn) ?? 0, mileageRateCents: centsOf(draft.mileageRate) ?? 0, claimIbanDays: Number(draft.claimIbanDays), claimMails: draft.claimMails }),
    save: (body) => this.api.postVoid(apiUrl('accounting', 'updateTaxSettings'), body),
  });
  protected readonly errors = computed<Record<string, string>>(() => (this.form.status() === 'invalid' ? { ...this.form.fieldErrors(), ...problemsOf(this.form.draft()) } : {}));

  constructor() {
    effect(() => {
      const { smallBusiness, businessLimitCents, businessWarnCents, mileageRateCents, claimIbanDays, claimMails } = this.tax();
      untracked(() => this.form.load({ smallBusiness, limit: euroInput(businessLimitCents), warn: euroInput(businessWarnCents), mileageRate: euroInput(mileageRateCents), claimIbanDays: String(claimIbanDays), claimMails }));
    });
  }

  protected set(change: Partial<TaxDraft>, timing: 'later' | 'now' = 'later'): void {
    this.form.update((draft) => ({ ...draft, ...change }), timing);
  }
}

function problemsOf({ limit, warn, mileageRate, claimIbanDays }: TaxDraft): Record<string, string> {
  const problems: Record<string, string> = {};
  const [limitCents, warnCents] = [centsOf(limit), centsOf(warn)];
  const rateCents = centsOf(mileageRate);
  const days = Number(claimIbanDays);
  if (!Number.isInteger(days) || days < CLAIM_IBAN_DAYS.min || days > CLAIM_IBAN_DAYS.max) problems['claimIbanDays'] = 'format';
  if (rateCents === null || rateCents < 0) problems['mileageRateCents'] = 'format';
  else if (rateCents > MILEAGE_RATE_MAX_CENTS) problems['mileageRateCents'] = 'too_big';
  if (limitCents === null || limitCents < 0) problems['businessLimitCents'] = 'format';
  if (warnCents === null || warnCents < 0) problems['businessWarnCents'] = 'format';
  else if (limitCents !== null && warnCents > limitCents) problems['businessWarnCents'] = 'above_limit';
  return problems;
}
