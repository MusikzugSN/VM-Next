import { Inject, Module, type OnModuleInit } from '@nestjs/common';
import { MulterModule } from '@nestjs/platform-express';
import { RECEIPT_MAX_FILES } from '@vm-web/shared';
import { EnsembleResolvers } from '../access/ensemble-resolvers';
import { ensureUploadTempDir } from '../common/files/upload-temp';
import { AppConfig } from '../config/app-config.service';
import { MaintenanceModule } from '../maintenance/maintenance.module';
import { MaintenanceService } from '../maintenance/maintenance.service';
import { MembersCoreModule } from '../members-core/members-core.module';
import { ACCOUNTING_CONTROLLERS, ACCOUNTING_PROVIDERS } from './accounting.providers';
import { AccountsRepository } from './accounts.repository';
import { ClaimsRepository } from './claims.repository';
import { ClaimsService } from './claims.service';
import { EntriesRepository } from './entries.repository';

@Module({
  imports: [
    MaintenanceModule,
    MembersCoreModule,
    MulterModule.registerAsync({
      inject: [AppConfig],
      useFactory: (config: AppConfig) => ({
        dest: ensureUploadTempDir(),
        limits: { fileSize: config.get('UPLOAD_MAX_FILE_MB') * 1024 * 1024, files: RECEIPT_MAX_FILES, fields: 5 },
      }),
    }),
  ],
  controllers: ACCOUNTING_CONTROLLERS,
  providers: ACCOUNTING_PROVIDERS,
})
export class AccountingModule implements OnModuleInit {
  constructor(
    @Inject(EnsembleResolvers) private readonly resolvers: EnsembleResolvers,
    @Inject(AccountsRepository) private readonly accounts: AccountsRepository,
    @Inject(EntriesRepository) private readonly entries: EntriesRepository,
    @Inject(ClaimsRepository) private readonly claims: ClaimsRepository,
    @Inject(ClaimsService) private readonly claimsService: ClaimsService,
    @Inject(MaintenanceService) private readonly maintenance: MaintenanceService,
  ) {}

  onModuleInit(): void {
    this.resolvers.register('accounting-account', (id) => this.accounts.ensembleOf(id));
    this.resolvers.register('accounting-entry', (id) => this.entries.ensembleOf(id));
    this.resolvers.register('accounting-claim', (id) => this.claims.ensembleOf(id));
    this.maintenance.register('claimIbansCleared', (today) => this.claimsService.clearIbans(today));
  }
}
