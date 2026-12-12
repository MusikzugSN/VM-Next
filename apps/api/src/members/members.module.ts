import { Module } from '@nestjs/common';
import { ChecksModule } from '../checks/checks.module';
import { MembershipsModule } from '../memberships/memberships.module';
import { MemberSettingsModule } from '../member-settings/member-settings.module';
import { MemberRecordsRepository } from './member-records.repository';
import { MemberRecordsService } from './member-records.service';
import { MemberStatusService } from './member-status.service';
import { MembersController } from './members.controller';
import { MembersRepository } from './members.repository';
import { MembersService } from './members.service';

@Module({
  imports: [MemberSettingsModule, MembershipsModule, ChecksModule],
  controllers: [MembersController],
  providers: [MembersService, MembersRepository, MemberRecordsService, MemberRecordsRepository, MemberStatusService],
})
export class MembersModule {}
