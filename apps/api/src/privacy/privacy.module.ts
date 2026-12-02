import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { MemberSettingsModule } from '../member-settings/member-settings.module';
import { AccountRepository } from './account.repository';
import { AccountService } from './account.service';
import { ArchiveRepository } from './archive.repository';
import { ArchiveService } from './archive.service';
import { AuditViewRepository } from './audit-view.repository';
import { AuditViewService } from './audit-view.service';
import { AuditController } from './audit.controller';
import { ChangeRequestsRepository } from './change-requests.repository';
import { ChangeRequestsService } from './change-requests.service';
import { DataExportRepository } from './data-export.repository';
import { DataExportService } from './data-export.service';
import { IDP_FETCH, IdentityProviderService } from './idp/identity-provider.service';
import { MaintenanceService } from './maintenance.service';
import { MemberFieldsModule } from '../member-fields/member-fields.module';
import { MeMemberService } from './me-member.service';
import { MePrivacyController } from './me-privacy.controller';
import { MemberArchiveController } from './member-archive.controller';
import { MemberConsentsService } from './member-consents.service';
import { MemberPrivacyController } from './member-privacy.controller';
import { PrivacyRepository } from './privacy.repository';
import { RequestsController } from './requests.controller';
import { VisibilityRepository } from './visibility.repository';

@Module({
  imports: [AuthModule, MemberSettingsModule, MemberFieldsModule],
  controllers: [MemberPrivacyController, MePrivacyController, RequestsController, MemberArchiveController, AuditController],
  providers: [
    { provide: IDP_FETCH, useValue: (input: string, init?: RequestInit) => fetch(input, init) },
    IdentityProviderService,
    PrivacyRepository,
    VisibilityRepository,
    AccountRepository,
    AccountService,
    MemberConsentsService,
    ChangeRequestsRepository,
    ChangeRequestsService,
    ArchiveRepository,
    ArchiveService,
    AuditViewRepository,
    AuditViewService,
    DataExportRepository,
    DataExportService,
    MeMemberService,
    MaintenanceService,
  ],
  exports: [ChangeRequestsService, MaintenanceService, MemberConsentsService, AccountRepository, PrivacyRepository],
})
export class PrivacyModule {}
