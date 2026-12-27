import { DrizzleLegalStore, LEGAL_STORE } from '../legal/legal.store';
import { AccountingAccessService } from './accounting-access.service';
import { AccountingReportService } from './accounting-report.service';
import { AccountingReportsRepository } from './accounting-reports.repository';
import { AccountingSettingsController } from './accounting-settings.controller';
import { AccountingSettingsService } from './accounting-settings.service';
import { AccountsController } from './accounts.controller';
import { AccountsRepository } from './accounts.repository';
import { AccountsService } from './accounts.service';
import { CashAuditController } from './cash-audit.controller';
import { CashAuditRepository } from './cash-audit.repository';
import { CashAuditService } from './cash-audit.service';
import { ClaimMailsService } from './claim-mails.service';
import { ClaimsController } from './claims.controller';
import { ClaimsRepository } from './claims.repository';
import { ClaimsService } from './claims.service';
import { ClosingController } from './closing.controller';
import { ClosingRepository } from './closing.repository';
import { ClosingService } from './closing.service';
import { DonationCertificatesRepository } from './donation-certificates.repository';
import { DonationCertificatesService } from './donation-certificates.service';
import { DonationIssuerService } from './donation-issuer.service';
import { EntriesController } from './entries.controller';
import { EntriesRepository } from './entries.repository';
import { EntriesService } from './entries.service';
import { MasterDataRepository } from './master-data.repository';
import { PostingRepository } from './posting.repository';
import { ReceiptsController } from './receipts.controller';
import { ReceiptsRepository } from './receipts.repository';
import { ReceiptsService } from './receipts.service';

export const ACCOUNTING_CONTROLLERS = [AccountsController, EntriesController, ReceiptsController, ClaimsController, ClosingController, CashAuditController, AccountingSettingsController];

export const ACCOUNTING_PROVIDERS = [
  AccountingAccessService,
  AccountsRepository,
  AccountsService,
  EntriesRepository,
  PostingRepository,
  EntriesService,
  ReceiptsRepository,
  ReceiptsService,
  MasterDataRepository,
  ClaimsRepository,
  ClaimMailsService,
  ClaimsService,
  { provide: LEGAL_STORE, useClass: DrizzleLegalStore },
  DonationIssuerService,
  DonationCertificatesRepository,
  DonationCertificatesService,
  AccountingSettingsService,
  ClosingRepository,
  ClosingService,
  AccountingReportsRepository,
  AccountingReportService,
  CashAuditRepository,
  CashAuditService,
];
