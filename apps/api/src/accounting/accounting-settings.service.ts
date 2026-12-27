import { Inject, Injectable } from '@nestjs/common';
import type { AccountingSettingsResponse, DonationSettings, TaxSettings } from '@vm-web/shared';
import type { AccessContext } from '../access/access-context';
import { ProblemException } from '../common/problem-details/problem.exception';
import { AccountingAccessService } from './accounting-access.service';
import { namedEnsembles } from './accounts.service';
import { DonationIssuerService } from './donation-issuer.service';
import { unprintableErrors } from './donation-certificate-pdf';
import { MasterDataRepository } from './master-data.repository';

@Injectable()
export class AccountingSettingsService {
  constructor(
    @Inject(MasterDataRepository) private readonly repo: MasterDataRepository,
    @Inject(DonationIssuerService) private readonly issuer: DonationIssuerService,
    @Inject(AccountingAccessService) private readonly accounting: AccountingAccessService,
  ) {}

  async get(access: AccessContext): Promise<AccountingSettingsResponse> {
    const [tax, categories, areas, projects, donations, legalIssuer] = await Promise.all([
      this.repo.tax(),
      this.repo.categories(),
      this.repo.areas(),
      this.repo.projects(),
      this.repo.donations(),
      this.issuer.legal(),
    ]);
    return { tax, categories, areas, projects, ensembles: namedEnsembles(access, access.allEnsembleIds()), donations, legalIssuer, today: this.accounting.today() };
  }

  async updateTax(tax: TaxSettings): Promise<void> {
    if (tax.businessWarnCents > tax.businessLimitCents) throw ProblemException.validation([{ path: '/body/businessWarnCents', code: 'above_limit' }]);
    await this.repo.updateTax(tax);
  }

  async updateDonations(donations: DonationSettings): Promise<void> {
    if (donations.noticeOn && donations.noticeOn > this.accounting.today()) throw ProblemException.validation([{ path: '/body/noticeOn', code: 'date_in_future' }]);
    const { issuer, taxOffice, taxNumber, purposes, signer, signerRole } = donations;
    const errors = [...(await unprintableErrors('/body', { taxOffice, taxNumber, purposes, signer, signerRole })), ...(await unprintableErrors('/body/issuer', issuer))];
    if (errors.length) throw ProblemException.validation(errors);
    await this.repo.updateDonations(donations);
  }
}
