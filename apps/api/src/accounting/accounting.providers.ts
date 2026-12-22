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
import { ClosingController } from './closing.controller';
import { ClosingRepository } from './closing.repository';
import { ClosingService } from './closing.service';
import { EntriesController } from './entries.controller';
import { EntriesRepository } from './entries.repository';
import { EntriesService } from './entries.service';
import { MasterDataRepository } from './master-data.repository';
import { PostingRepository } from './posting.repository';
import { ReceiptsController } from './receipts.controller';
import { ReceiptsRepository } from './receipts.repository';
import { ReceiptsService } from './receipts.service';

export const ACCOUNTING_CONTROLLERS = [AccountsController, EntriesController, ReceiptsController, ClosingController, CashAuditController, AccountingSettingsController];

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
  AccountingSettingsService,
  ClosingRepository,
  ClosingService,
  AccountingReportsRepository,
  AccountingReportService,
  CashAuditRepository,
  CashAuditService,
];
