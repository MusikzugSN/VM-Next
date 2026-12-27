import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { TranslocoPipe } from '@jsverse/transloco';
import { accountingSettingsResponseSchema, apiUrl } from '@vm-web/shared';

import { ApiClient } from '../../../core/api/api-client';
import { SectionProblem } from '../../../shared/ui/section-problem';
import { DonationSettingsCard } from './donation-settings';
import { MasterDataSection } from './master-data-section';
import { TaxSettingsCard } from './tax-settings';

@Component({
  selector: 'vm-accounting-settings-page',
  imports: [TranslocoPipe, SectionProblem, DonationSettingsCard, MasterDataSection, TaxSettingsCard],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './settings-page.html',
})
export class SettingsPage {
  private readonly api = inject(ApiClient);

  protected readonly settings = rxResource({ stream: () => this.api.get(apiUrl('accounting', 'settings'), accountingSettingsResponseSchema) });
}
