import { Inject, Injectable } from '@nestjs/common';
import type { AccountingSettingsResponse, TaxSettings } from '@vm-web/shared';
import type { AccessContext } from '../access/access-context';
import { ProblemException } from '../common/problem-details/problem.exception';
import { namedEnsembles } from './accounts.service';
import { MasterDataRepository } from './master-data.repository';

@Injectable()
export class AccountingSettingsService {
  constructor(@Inject(MasterDataRepository) private readonly repo: MasterDataRepository) {}

  async get(access: AccessContext): Promise<AccountingSettingsResponse> {
    const [tax, categories, areas, projects] = await Promise.all([this.repo.tax(), this.repo.categories(), this.repo.areas(), this.repo.projects()]);
    return { tax, categories, areas, projects, ensembles: namedEnsembles(access, access.allEnsembleIds()) };
  }

  async updateTax(tax: TaxSettings): Promise<void> {
    if (tax.businessWarnCents > tax.businessLimitCents) throw ProblemException.validation([{ path: '/body/businessWarnCents', code: 'above_limit' }]);
    await this.repo.updateTax(tax);
  }
}
