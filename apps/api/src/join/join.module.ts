import { Module } from '@nestjs/common';
import { MaintenanceModule } from '../maintenance/maintenance.module';
import { MemberSettingsModule } from '../member-settings/member-settings.module';
import { MembersModule } from '../members/members.module';
import { PrivacyModule } from '../privacy/privacy.module';
import { ApplicationsController } from './applications.controller';
import { ApplicationsDataModule } from './applications-data.module';
import { ApplicationsService } from './applications.service';
import { JoinController } from './join.controller';
import { JoinService } from './join.service';

@Module({
  imports: [MemberSettingsModule, MembersModule, PrivacyModule, ApplicationsDataModule, MaintenanceModule],
  controllers: [JoinController, ApplicationsController],
  providers: [JoinService, ApplicationsService],
})
export class JoinModule {}
