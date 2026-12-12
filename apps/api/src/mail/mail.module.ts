import { Global, Module } from '@nestjs/common';
import { MAIL_TRANSPORT, MailService } from './mail.service';

@Global()
@Module({
  providers: [MailService, { provide: MAIL_TRANSPORT, useValue: null }],
  exports: [MailService],
})
export class MailModule {}
