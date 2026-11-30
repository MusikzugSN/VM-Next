import { Module } from '@nestjs/common';
import { MemberSettingsController } from './member-settings.controller';
import { StatuteRepository } from './statute.repository';
import { StatuteService } from './statute.service';

@Module({
  controllers: [MemberSettingsController],
  providers: [StatuteService, StatuteRepository],
  exports: [StatuteService],
})
export class MemberSettingsModule {}
