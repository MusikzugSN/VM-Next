import { Module } from '@nestjs/common';
import { MemberSettingsModule } from '../member-settings/member-settings.module';
import { MembersModule } from '../members/members.module';
import { PrivacyModule } from '../privacy/privacy.module';
import { ApplicationsController } from './applications.controller';
import { ApplicationsRepository } from './applications.repository';
import { ApplicationsService } from './applications.service';
import { JoinController } from './join.controller';
import { JoinService } from './join.service';

@Module({
  imports: [MemberSettingsModule, MembersModule, PrivacyModule],
  controllers: [JoinController, ApplicationsController],
  providers: [ApplicationsRepository, JoinService, ApplicationsService],
})
export class JoinModule {}
