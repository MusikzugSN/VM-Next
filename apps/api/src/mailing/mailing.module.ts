import { Module } from '@nestjs/common';
import { MaintenanceModule } from '../maintenance/maintenance.module';
import { MemberSettingsModule } from '../member-settings/member-settings.module';
import { MailingController } from './mailing.controller';
import { MailingRepository } from './mailing.repository';
import { MailingService } from './mailing.service';
import { UnsubscribeLimiter } from './unsubscribe-limiter';

@Module({
  imports: [MemberSettingsModule, MaintenanceModule],
  controllers: [MailingController],
  providers: [MailingService, MailingRepository, UnsubscribeLimiter],
})
export class MailingModule {}
