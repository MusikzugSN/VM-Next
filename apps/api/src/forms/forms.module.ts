import { Module } from '@nestjs/common';
import { LegalPagesModule } from '../legal/legal-pages.module';
import { MaintenanceModule } from '../maintenance/maintenance.module';
import { MemberSettingsModule } from '../member-settings/member-settings.module';
import { PrivacyModule } from '../privacy/privacy.module';
import { ConsentCodeController } from './consent-code.controller';
import { ConsentCodeService } from './consent-code.service';
import { FormsController } from './forms.controller';
import { FormsRepository } from './forms.repository';
import { FormsService } from './forms.service';

@Module({
  imports: [PrivacyModule, MemberSettingsModule, LegalPagesModule, MaintenanceModule],
  controllers: [FormsController, ConsentCodeController],
  providers: [FormsRepository, FormsService, ConsentCodeService],
})
export class FormsModule {}
