import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, model, output, signal, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import {
  apiUrl,
  APP_ROUTES,
  createdResponseSchema,
  DONATION_CITY_MAX,
  DONATION_NAME_MAX,
  DONATION_POSTAL_CODE_MAX,
  DONATION_STREET_MAX,
  donationCertificateDraftResponseSchema,
  donationPartySchema,
  type ClaimDetailsResponse,
  type DonationParty,
} from '@vm-web/shared';
import { VmField, VmFieldError, VmFieldLabel, VmInput } from '@vm-web/ui';

import { ActionRunner } from '../../../core/actions/action-runner';
import { fieldProblemHandler } from '../../../core/actions/field-problem-handler';
import { ApiClient } from '../../../core/api/api-client';
import { SessionStore } from '../../../core/auth/session.store';
import { valueOr } from '../../../core/util/resource-value';
import { FormDialog, runDialogSave } from '../../../shared/ui/form-dialog';
import { SectionProblem } from '../../../shared/ui/section-problem';
import { EuroPipe } from '../ui/euro.pipe';

const NOBODY: DonationParty = { name: '', street: '', postalCode: '', city: '' };

@Component({
  selector: 'vm-certificate-dialog',
  imports: [DatePipe, RouterLink, TranslocoPipe, VmField, VmFieldError, VmFieldLabel, VmInput, FormDialog, SectionProblem, EuroPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  templateUrl: './certificate-dialog.html',
})
export class CertificateDialog {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);
  private readonly session = inject(SessionStore);
  private readonly transloco = inject(TranslocoService);

  readonly open = model(false);
  readonly claim = input.required<ClaimDetailsResponse>();
  readonly created = output<void>();

  protected readonly fields = [
    { name: 'name', max: DONATION_NAME_MAX },
    { name: 'street', max: DONATION_STREET_MAX },
    { name: 'postalCode', max: DONATION_POSTAL_CODE_MAX },
    { name: 'city', max: DONATION_CITY_MAX },
  ] as const;
  protected readonly settingsPath = APP_ROUTES.accounting.settings;
  protected readonly canChangeSettings = computed(() => this.session.can('accounting.settings'));
  protected readonly draft = rxResource({
    params: () => (this.open() ? this.claim().id : undefined),
    stream: ({ params }) => this.api.get(apiUrl('accounting', 'donationCertificateDraft', { claimId: params }), donationCertificateDraftResponseSchema),
  });
  protected readonly ready = computed(() => valueOr(this.draft, null));
  protected readonly possible = computed(() => this.ready()?.problems.length === 0);
  protected readonly expired = computed(() => this.ready()?.problems.includes('expired') === true);
  protected readonly missing = computed(() =>
    (this.ready()?.problems ?? [])
      .filter((problem) => problem !== 'expired')
      .map((problem) => this.transloco.translate<string>(`accounting.donations.fields.${problem}`))
      .join(', '),
  );
  protected readonly donor = signal<DonationParty>(NOBODY);
  protected readonly errors = signal<Record<string, string>>({});
  protected readonly busy = signal(false);
  protected readonly valid = computed(() => donationPartySchema.safeParse(this.donor()).success);

  constructor() {
    effect(() => {
      const donor = this.ready()?.donor;
      untracked(() => {
        this.donor.set({ name: donor?.name ?? '', street: donor?.street ?? '', postalCode: donor?.postalCode ?? '', city: donor?.city ?? '' });
        this.errors.set({});
      });
    });
  }

  protected setText(field: keyof DonationParty, value: string): void {
    this.donor.update((donor) => ({ ...donor, [field]: value }));
  }

  protected submit(): void {
    const body = { donor: donationPartySchema.parse(this.donor()), replacesId: this.ready()?.replaces?.id ?? null };
    this.errors.set({});
    void runDialogSave({ busy: this.busy, open: this.open }, async () => {
      const done = await this.actions.runOnce(() => this.api.post(apiUrl('accounting', 'createDonationCertificate', { claimId: this.claim().id }), body, createdResponseSchema), {
        success: { key: 'accounting.donations.certificate.created' },
        onProblem: fieldProblemHandler(this.errors, () => undefined),
      });
      if (done) this.created.emit();
      return !!done;
    });
  }
}
