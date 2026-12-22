import { Module } from '@nestjs/common';
import { HonorsModule } from '../honors/honors.module';
import { ApplicationsDataModule } from '../join/applications-data.module';
import { MemberSettingsModule } from '../member-settings/member-settings.module';
import { MembershipsModule } from '../memberships/memberships.module';
import { PrivacyModule } from '../privacy/privacy.module';
import { ChecksController } from './checks.controller';
import { ChecksRepository } from './checks.repository';
import { ChecksService } from './checks.service';

@Module({
  imports: [MemberSettingsModule, MembershipsModule, PrivacyModule, HonorsModule, ApplicationsDataModule],
  controllers: [ChecksController],
  providers: [ChecksService, ChecksRepository],
  exports: [ChecksService],
})
export class ChecksModule {}
