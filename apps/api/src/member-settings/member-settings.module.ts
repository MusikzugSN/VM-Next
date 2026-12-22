import { Module } from '@nestjs/common';
import { CheckSettingsRepository } from './check-settings.repository';
import { CheckSettingsService } from './check-settings.service';
import { ActiveMembersRepository } from './active-members.repository';
import { ConsentTypesService } from './consent-types.service';
import { RetentionRepository } from './retention.repository';
import { RetentionService } from './retention.service';
import { JoinSettingsRepository } from './join-settings.repository';
import { JoinSettingsService } from './join-settings.service';
import { HonorRulesService } from './honor-rules.service';
import { QualificationTypesRepository } from './qualification-types.repository';
import { QualificationTypesService } from './qualification-types.service';
import { MemberSettingsController } from './member-settings.controller';
import { MemberFieldsRepository } from './member-fields.repository';
import { MemberFieldsService } from './member-fields.service';
import { MemberNumberRepository } from './member-number.repository';
import { MemberNumberService } from './member-number.service';
import { RulesRepository } from './rules.repository';
import { RulesService } from './rules.service';
import { StatuteService } from './statute.service';

@Module({
  controllers: [MemberSettingsController],
  providers: [RulesService, RulesRepository, StatuteService, MemberNumberService, MemberNumberRepository, CheckSettingsService, CheckSettingsRepository, QualificationTypesService, QualificationTypesRepository, HonorRulesService, ConsentTypesService, ActiveMembersRepository, RetentionService, RetentionRepository, JoinSettingsService, JoinSettingsRepository, MemberFieldsService, MemberFieldsRepository],
  exports: [StatuteService, RulesService, MemberNumberService, CheckSettingsService, HonorRulesService, QualificationTypesRepository, RetentionService, JoinSettingsService, MemberFieldsService, MemberFieldsRepository],
})
export class MemberSettingsModule {}
