import { Module } from '@nestjs/common';
import { CheckSettingsRepository } from './check-settings.repository';
import { CheckSettingsService } from './check-settings.service';
import { MemberSettingsController } from './member-settings.controller';
import { MemberNumberRepository } from './member-number.repository';
import { MemberNumberService } from './member-number.service';
import { StatuteRepository } from './statute.repository';
import { StatuteService } from './statute.service';

@Module({
  controllers: [MemberSettingsController],
  providers: [StatuteService, StatuteRepository, MemberNumberService, MemberNumberRepository, CheckSettingsService, CheckSettingsRepository],
  exports: [StatuteService, MemberNumberService, CheckSettingsService],
})
export class MemberSettingsModule {}
