import { Inject, Injectable, Logger } from '@nestjs/common';
import { AppConfig } from '../config/app-config.service';
import { mailConfigured } from './mail-configured';
import { sendSmtp, type MailMessage } from './smtp-client';
import { describeError, maskEmails } from '../common/logging/describe-error';

export const MAIL_TRANSPORT = Symbol('MailTransport');
export type MailTransport = (message: MailMessage) => Promise<void>;

export interface OutgoingMail {
  to: string;
  subject: string;
  text: string;
}

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);

  constructor(
    @Inject(AppConfig) private readonly config: AppConfig,
    @Inject(MAIL_TRANSPORT) private readonly transport: MailTransport | null,
  ) {}

  configured(): boolean {
    return this.transport ? !!this.config.get('MAIL_FROM') : mailConfigured(this.config);
  }

  async send(mail: OutgoingMail): Promise<boolean> {
    const from = this.config.get('MAIL_FROM');
    if (!this.configured() || !from) return false;
    const message: MailMessage = { from, to: mail.to, subject: mail.subject, text: mail.text };
    try {
      if (this.transport) await this.transport(message);
      else {
        await sendSmtp(
          {
            host: this.config.get('SMTP_HOST') as string,
            port: this.config.get('SMTP_PORT'),
            security: this.config.get('SMTP_SECURITY'),
            user: this.config.get('SMTP_USER'),
            password: this.config.get('SMTP_PASSWORD'),
          },
          message,
        );
      }
      return true;
    } catch (error) {
      this.logger.warn(`Mail to ${maskEmails(mail.to)} failed: ${describeError(error)}`);
      return false;
    }
  }
}
