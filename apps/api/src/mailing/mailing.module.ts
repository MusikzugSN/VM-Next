import { Module } from '@nestjs/common';
import { MemberSettingsModule } from '../member-settings/member-settings.module';
import { PrivacyModule } from '../privacy/privacy.module';
import { MailingController } from './mailing.controller';
import { MailingRepository } from './mailing.repository';
import { MailingService } from './mailing.service';
import { UnsubscribeLimiter } from './unsubscribe-limiter';

@Module({
  imports: [MemberSettingsModule, PrivacyModule],
  controllers: [MailingController],
  providers: [MailingService, MailingRepository, UnsubscribeLimiter],
})
export class MailingModule {}
