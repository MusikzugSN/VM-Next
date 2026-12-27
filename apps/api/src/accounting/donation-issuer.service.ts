import { Inject, Injectable } from '@nestjs/common';
import { donationPartySchema, type DonationParty } from '@vm-web/shared';
import { LEGAL_STORE, type ILegalStore } from '../legal/legal.store';
import { unprintableErrors } from './donation-certificate-pdf';

@Injectable()
export class DonationIssuerService {
  constructor(@Inject(LEGAL_STORE) private readonly store: ILegalStore) {}

  async legal(): Promise<DonationParty | null> {
    const { legalName, address } = (await this.store.get()).imprintData;
    const issuer = donationPartySchema.safeParse({ name: legalName, ...address });
    if (!issuer.success || (await unprintableErrors('', issuer.data)).length) return null;
    return issuer.data;
  }
}
