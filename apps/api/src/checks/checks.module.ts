import { Module } from '@nestjs/common';
import { MemberSettingsModule } from '../member-settings/member-settings.module';
import { MembershipsModule } from '../memberships/memberships.module';
import { ChecksController } from './checks.controller';
import { ChecksRepository } from './checks.repository';
import { ChecksService } from './checks.service';

@Module({
  imports: [MemberSettingsModule, MembershipsModule],
  controllers: [ChecksController],
  providers: [ChecksService, ChecksRepository],
  exports: [ChecksService],
})
export class ChecksModule {}
