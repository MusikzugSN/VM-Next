import { Inject, Injectable } from '@nestjs/common';
import type { CheckSettings } from '@vm-web/shared';
import { AuditRecorder } from '../members-core/audit/audit-recorder';
import { CheckSettingsRepository } from './check-settings.repository';

export const CHECK_SETTINGS_AUDIT_BLOCK = 'check-settings';

@Injectable()
export class CheckSettingsService {
  constructor(
    @Inject(CheckSettingsRepository) private readonly repo: CheckSettingsRepository,
    @Inject(AuditRecorder) private readonly audit: AuditRecorder,
  ) {}

  get(): Promise<CheckSettings> {
    return this.repo.get();
  }

  async save(settings: CheckSettings): Promise<CheckSettings> {
    const before = await this.repo.save(settings);
    this.audit.diff(before, settings);
    return settings;
  }
}
