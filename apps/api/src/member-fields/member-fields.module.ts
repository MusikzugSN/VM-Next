import { Module } from '@nestjs/common';
import { LegalPagesModule } from '../legal/legal-pages.module';
import { MemberFieldValuesController } from './member-field-values.controller';
import { MemberFieldsSettingsController } from './member-fields-settings.controller';
import { MemberFieldsRepository } from './member-fields.repository';
import { MemberFieldsService } from './member-fields.service';

@Module({
  imports: [LegalPagesModule],
  controllers: [MemberFieldsSettingsController, MemberFieldValuesController],
  providers: [MemberFieldsService, MemberFieldsRepository],
  exports: [MemberFieldsService],
})
export class MemberFieldsModule {}
