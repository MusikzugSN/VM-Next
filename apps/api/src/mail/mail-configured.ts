import type { AppConfig } from '../config/app-config.service';

export function mailConfigured(config: AppConfig): boolean {
  return !!config.get('MAIL_FROM') && !!config.get('SMTP_HOST');
}
