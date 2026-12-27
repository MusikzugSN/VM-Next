import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon } from '@ng-icons/core';
import { apiUrl, type ClaimDetailsResponse, type DonationCertificate } from '@vm-web/shared';
import { VmBadge, VmButton, VmCard, VmIconButton } from '@vm-web/ui';

import { withQuery } from '../../../core/api/urls';
import { CertificateDialog } from './certificate-dialog';

@Component({
  selector: 'vm-claim-certificates',
  imports: [DatePipe, TranslocoPipe, NgIcon, VmBadge, VmButton, VmCard, VmIconButton, CertificateDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  templateUrl: './claim-certificates.html',
})
export class ClaimCertificates {
  readonly claim = input.required<ClaimDetailsResponse>();
  readonly viewed = output<DonationCertificate>();
  readonly changed = output<void>();

  protected readonly creating = signal(false);
  protected readonly certified = computed(() => this.claim().certificates.some((certificate) => certificate.valid));
  protected readonly hintKey = computed(() => {
    if (this.claim().isOwn) return this.certified() ? 'accounting.donations.certificate.ownHint' : 'accounting.donations.certificate.ownVoid';
    if (this.certified()) return 'accounting.donations.certificate.signHint';
    return this.claim().certificates.length ? 'accounting.donations.certificate.returnHint' : 'accounting.donations.certificate.none';
  });

  protected downloadUrl(certificate: DonationCertificate): string {
    return withQuery(apiUrl('accounting', 'receiptFile', { receiptId: certificate.id }), { download: true });
  }
}
