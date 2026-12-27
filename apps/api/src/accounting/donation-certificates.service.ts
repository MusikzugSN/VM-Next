import { Inject, Injectable } from '@nestjs/common';
import {
  donationIssuer,
  donationProblems,
  downloadFileName,
  partialDonationPartySchema,
  sanitizeFileName,
  type CreateDonationCertificateBody,
  type DonationCertificateDraftResponse,
  type DonationParty,
  type DonationProblem,
  type DonationSettings,
  type PartialDonationParty,
} from '@vm-web/shared';
import type { AccessContext } from '../access/access-context';
import type { AccessUser } from '../access/access.repository';
import { ProblemException } from '../common/problem-details/problem.exception';
import { AccountingAccessService } from './accounting-access.service';
import { ACCOUNTING_TEXTS } from './accounting-texts';
import type { ClaimDetailRow } from './claims.repository';
import { ClaimsService } from './claims.service';
import { donationCertificatePdf, unprintableErrors } from './donation-certificate-pdf';
import { DonationCertificatesRepository } from './donation-certificates.repository';
import { DonationIssuerService } from './donation-issuer.service';
import { MasterDataRepository } from './master-data.repository';
import { ReceiptsService, type NewReceipt } from './receipts.service';

interface CertificateBasis {
  settings: DonationSettings;
  issuer: DonationParty | null;
  problems: DonationProblem[];
}

type DonatedClaim = ClaimDetailRow & { entryId: string };

@Injectable()
export class DonationCertificatesService {
  constructor(
    @Inject(DonationCertificatesRepository) private readonly repo: DonationCertificatesRepository,
    @Inject(ClaimsService) private readonly claims: ClaimsService,
    @Inject(MasterDataRepository) private readonly master: MasterDataRepository,
    @Inject(DonationIssuerService) private readonly issuer: DonationIssuerService,
    @Inject(ReceiptsService) private readonly receipts: ReceiptsService,
    @Inject(AccountingAccessService) private readonly accounting: AccountingAccessService,
  ) {}

  async draft(access: AccessContext, claimId: string): Promise<DonationCertificateDraftResponse> {
    const claim = await this.donated(access, claimId);
    const [{ problems }, donor, certificates] = await Promise.all([this.basis(), this.donorOf(claim), this.repo.ofClaim(claimId)]);
    const current = certificates.find((certificate) => certificate.valid);
    return {
      donor,
      amountCents: claim.amountCents,
      donatedOn: this.claims.dayOf(claim.submittedAt),
      problems,
      replaces: current ? { id: current.id, issuedOn: current.issuedOn } : null,
    };
  }

  async create(access: AccessContext, user: AccessUser, claimId: string, { donor, replacesId }: CreateDonationCertificateBody): Promise<{ id: string }> {
    const claim = await this.donated(access, claimId);
    const { settings, issuer, problems } = await this.basis();
    const missing = problems.filter((problem) => problem !== 'expired');
    if (missing.length || !issuer) throw new ProblemException(409, 'donation-settings-incomplete', 'Donation settings are incomplete', missing.map((problem) => ({ path: `/settings/${problem}`, code: 'incomplete' })));
    if (problems.length) throw ProblemException.conflict('donation-notice-expired');
    const unprintable = await unprintableErrors('/body/donor', donor);
    if (unprintable.length) throw ProblemException.validation(unprintable);
    const issuedOn = this.accounting.today();
    const number = (await this.repo.entryNumber(claim.entryId)) ?? '';
    const file: NewReceipt = {
      kind: 'own',
      fileName: downloadFileName(sanitizeFileName(ACCOUNTING_TEXTS.certificate.file(donor.name)), 'pdf'),
      bytes: await donationCertificatePdf({ settings, issuer, donor, amountCents: claim.amountCents, donatedOn: this.claims.dayOf(claim.submittedAt), issuedOn, number }),
      mime: 'application/pdf',
      extension: 'pdf',
      issuer: donor.name,
      issuedOn,
      amountCents: claim.amountCents,
    };
    const { actor } = this.accounting.booking(access, user);
    return { id: await this.receipts.storeWith(user, claim.ensembleId, [file], ([row]) => this.repo.add({ claimId, entryId: claim.entryId, issuedOn, replacesId }, row, actor)) };
  }

  private async donated(access: AccessContext, claimId: string): Promise<DonatedClaim> {
    const { claim } = await this.claims.foreign(access, claimId);
    const { entryId } = claim;
    if (claim.status !== 'donated' || !entryId) throw ProblemException.conflict('claim-not-donated');
    return { ...claim, entryId };
  }

  private async basis(): Promise<CertificateBasis> {
    const [settings, legal] = await Promise.all([this.master.donations(), this.issuer.legal()]);
    const issuer = donationIssuer(settings, legal);
    return { settings, issuer, problems: donationProblems(settings, issuer, this.accounting.today()) };
  }

  private async donorOf(claim: ClaimDetailRow): Promise<PartialDonationParty> {
    const member = claim.submittedById ? await this.repo.memberOf(claim.submittedById) : null;
    return fitting(member ?? { name: claim.submittedBy, street: null, postalCode: null, city: null });
  }
}

function fitting(party: PartialDonationParty): PartialDonationParty {
  const { shape } = partialDonationPartySchema;
  return { name: shape.name.catch(null).parse(party.name), street: shape.street.catch(null).parse(party.street), postalCode: shape.postalCode.catch(null).parse(party.postalCode), city: shape.city.catch(null).parse(party.city) };
}
