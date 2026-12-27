import { ChangeDetectionStrategy, Component, computed, effect, inject, input, untracked } from '@angular/core';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import {
  apiUrl,
  ASSESSMENT_PERIOD_PATTERN,
  DONATION_CITY_MAX,
  DONATION_NAME_MAX,
  DONATION_NOTICES,
  DONATION_PERIOD_MAX,
  DONATION_POSTAL_CODE_MAX,
  DONATION_PURPOSES_MAX,
  DONATION_SIGNER_MAX,
  DONATION_STREET_MAX,
  DONATION_TAX_NUMBER_MAX,
  DONATION_TAX_OFFICE_MAX,
  donationIssuer,
  donationProblems,
  NOTICE_VALID_YEARS,
  noticeValidThrough,
  type DonationNotice,
  type DonationParty,
  type DonationSettings,
} from '@vm-web/shared';
import { VmCard, VmField, VmFieldError, VmFieldLabel, VmInput, VmSelect } from '@vm-web/ui';

import { ApiClient } from '../../../core/api/api-client';
import { autoSave } from '../../../core/forms/auto-save';
import { AutoSaveForm } from '../../../shared/ui/auto-save-form';
import { SaveState } from '../../../shared/ui/save-state';
import { ToggleField } from '../../../shared/ui/toggle-field';

const ISSUER_FIELDS = [
  { name: 'name', max: DONATION_NAME_MAX },
  { name: 'street', max: DONATION_STREET_MAX },
  { name: 'postalCode', max: DONATION_POSTAL_CODE_MAX },
  { name: 'city', max: DONATION_CITY_MAX },
] as const;
const SIGNER_FIELDS = [
  { name: 'signer', max: DONATION_SIGNER_MAX },
  { name: 'signerRole', max: DONATION_SIGNER_MAX },
] as const;

type IssuerField = (typeof ISSUER_FIELDS)[number]['name'];
type TextField = 'noticeOn' | 'taxOffice' | 'taxNumber' | 'assessmentPeriod' | 'purposes' | 'signer' | 'signerRole';
type DonationDraft = Record<IssuerField | TextField, string> & { notice: DonationNotice | ''; feesExcluded: boolean };

const EMPTY_DRAFT: DonationDraft = {
  name: '',
  street: '',
  postalCode: '',
  city: '',
  notice: '',
  noticeOn: '',
  taxOffice: '',
  taxNumber: '',
  assessmentPeriod: '',
  purposes: '',
  signer: '',
  signerRole: '',
  feesExcluded: true,
};

const orNull = (value: string): string | null => value.trim() || null;

@Component({
  selector: 'vm-donation-settings',
  imports: [TranslocoPipe, VmCard, VmField, VmFieldError, VmFieldLabel, VmInput, VmSelect, AutoSaveForm, SaveState, ToggleField],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  templateUrl: './donation-settings.html',
})
export class DonationSettingsCard {
  private readonly api = inject(ApiClient);
  private readonly transloco = inject(TranslocoService);

  readonly donations = input.required<DonationSettings>();
  readonly legalIssuer = input.required<DonationParty | null>();
  readonly today = input.required<string>();

  protected readonly notices = DONATION_NOTICES;
  protected readonly issuerFields = ISSUER_FIELDS;
  protected readonly signerFields = SIGNER_FIELDS;
  protected readonly taxOfficeMax = DONATION_TAX_OFFICE_MAX;
  protected readonly taxNumberMax = DONATION_TAX_NUMBER_MAX;
  protected readonly periodMax = DONATION_PERIOD_MAX;
  protected readonly purposesMax = DONATION_PURPOSES_MAX;

  protected readonly form = autoSave({
    initial: EMPTY_DRAFT,
    body: (draft): DonationSettings | null => (Object.keys(this.problemsOf(draft)).length ? null : toSettings(draft)),
    save: (body) => this.api.postVoid(apiUrl('accounting', 'updateDonationSettings'), body),
  });
  protected readonly errors = computed<Record<string, string>>(() => (this.form.status() === 'invalid' ? { ...this.form.fieldErrors(), ...this.problemsOf(this.form.draft()) } : {}));
  protected readonly problems = computed(() => {
    const settings = toSettings(this.form.draft());
    return donationProblems(settings, donationIssuer(settings, this.legalIssuer()), this.today());
  });
  protected readonly missing = computed(() =>
    this.problems()
      .filter((problem) => problem !== 'expired')
      .map((problem) => this.transloco.translate<string>(`accounting.donations.fields.${problem}`))
      .join(', '),
  );
  protected readonly expired = computed(() => this.problems().includes('expired'));
  protected readonly validity = computed(() => {
    const { notice, noticeOn } = toSettings(this.form.draft());
    const through = noticeValidThrough({ notice, noticeOn });
    return notice && through ? { years: NOTICE_VALID_YEARS[notice], date: through.split('-').reverse().join('.') } : null;
  });

  constructor() {
    effect(() => {
      const draft = toDraft(this.donations());
      untracked(() => this.form.load(draft));
    });
  }

  protected set(change: Partial<DonationDraft>, timing: 'later' | 'now' = 'later'): void {
    this.form.update((draft) => ({ ...draft, ...change }), timing);
  }

  protected setText(field: IssuerField | TextField, value: string): void {
    this.set({ [field]: value });
  }

  private problemsOf({ noticeOn, assessmentPeriod }: DonationDraft): Record<string, string> {
    const problems: Record<string, string> = {};
    if (noticeOn && noticeOn > this.today()) problems['noticeOn'] = 'date_in_future';
    if (assessmentPeriod.trim() && !ASSESSMENT_PERIOD_PATTERN.test(assessmentPeriod.trim())) problems['assessmentPeriod'] = 'invalid_format';
    return problems;
  }
}

function toDraft({ issuer, notice, feesExcluded, ...texts }: DonationSettings): DonationDraft {
  const filled = Object.entries({ ...issuer, ...texts }).map(([name, value]) => [name, value ?? '']);
  return { ...EMPTY_DRAFT, ...Object.fromEntries(filled), notice: notice ?? '', feesExcluded };
}

function toSettings(draft: DonationDraft): DonationSettings {
  return {
    issuer: { name: orNull(draft.name), street: orNull(draft.street), postalCode: orNull(draft.postalCode), city: orNull(draft.city) },
    notice: draft.notice || null,
    noticeOn: orNull(draft.noticeOn),
    taxOffice: orNull(draft.taxOffice),
    taxNumber: orNull(draft.taxNumber),
    assessmentPeriod: draft.notice === 'statutes' ? null : orNull(draft.assessmentPeriod),
    purposes: orNull(draft.purposes),
    feesExcluded: draft.feesExcluded,
    signer: orNull(draft.signer),
    signerRole: orNull(draft.signerRole),
  };
}
