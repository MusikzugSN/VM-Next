import { Module } from '@nestjs/common';
import { HonorsModule } from '../honors/honors.module';
import { ApplicationsRepository } from '../join/applications.repository';
import { MemberSettingsModule } from '../member-settings/member-settings.module';
import { MembershipsModule } from '../memberships/memberships.module';
import { PrivacyModule } from '../privacy/privacy.module';
import { ChecksController } from './checks.controller';
import { ChecksRepository } from './checks.repository';
import { ChecksService } from './checks.service';

@Module({
  imports: [MemberSettingsModule, MembershipsModule, PrivacyModule, HonorsModule],
  controllers: [ChecksController],
  providers: [ChecksService, ChecksRepository, ApplicationsRepository],
  exports: [ChecksService],
})
export class ChecksModule {}
