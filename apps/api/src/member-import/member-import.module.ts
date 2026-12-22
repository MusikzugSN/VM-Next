import { Module } from '@nestjs/common';
import { MaintenanceModule } from '../maintenance/maintenance.module';
import { MemberSettingsModule } from '../member-settings/member-settings.module';
import { MembersModule } from '../members/members.module';
import { PrivacyModule } from '../privacy/privacy.module';
import { MemberImportController } from './member-import.controller';
import { MemberImportRepository } from './member-import.repository';
import { MemberImportService } from './member-import.service';

@Module({
  imports: [MemberSettingsModule, MembersModule, PrivacyModule, MaintenanceModule],
  controllers: [MemberImportController],
  providers: [MemberImportRepository, MemberImportService],
})
export class MemberImportModule {}
