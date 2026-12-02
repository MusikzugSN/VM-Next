import { Module } from '@nestjs/common';
import { ChecksModule } from '../checks/checks.module';
import { HonorsModule } from '../honors/honors.module';
import { MemberAchievementsController } from './member-achievements.controller';
import { MemberAchievementsRepository } from './member-achievements.repository';
import { MemberAchievementsService } from './member-achievements.service';
import { MemberFieldsModule } from '../member-fields/member-fields.module';
import { MembershipsModule } from '../memberships/memberships.module';
import { MemberSettingsModule } from '../member-settings/member-settings.module';
import { MemberRecordsRepository } from './member-records.repository';
import { MemberRecordsService } from './member-records.service';
import { MemberStatusService } from './member-status.service';
import { MembersController } from './members.controller';
import { MembersRepository } from './members.repository';
import { MembersService } from './members.service';

@Module({
  imports: [MemberSettingsModule, MembershipsModule, ChecksModule, HonorsModule, MemberFieldsModule],
  controllers: [MembersController, MemberAchievementsController],
  providers: [MembersService, MembersRepository, MemberRecordsService, MemberRecordsRepository, MemberStatusService, MemberAchievementsService, MemberAchievementsRepository],
  exports: [MembersService],
})
export class MembersModule {}
