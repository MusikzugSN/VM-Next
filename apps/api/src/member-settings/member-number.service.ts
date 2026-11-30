import { Inject, Injectable } from '@nestjs/common';
import { formatMemberNumber, type MemberNumberSettings, type MemberNumberSettingsResponse } from '@vm-web/shared';
import { AuditRecorder } from '../members-core/audit/audit-recorder';
import { MemberNumberRepository } from './member-number.repository';

export const MEMBER_NUMBER_AUDIT_BLOCK = 'member-number';

@Injectable()
export class MemberNumberService {
  constructor(
    @Inject(MemberNumberRepository)
    private readonly repo: MemberNumberRepository,
    @Inject(AuditRecorder) private readonly audit: AuditRecorder,
  ) {}

  async get(): Promise<MemberNumberSettingsResponse> {
    return this.withExample(await this.repo.get());
  }

  async next(): Promise<string> {
    const settings = await this.repo.get();
    return formatMemberNumber(settings, settings.nextNumber);
  }

  async save(settings: MemberNumberSettings): Promise<MemberNumberSettingsResponse> {
    const before = await this.repo.save(settings);
    this.audit.diff(before, settings);
    return this.withExample(settings);
  }

  private withExample(settings: MemberNumberSettings): MemberNumberSettingsResponse {
    return {
      ...settings,
      example: formatMemberNumber(settings, settings.nextNumber),
    };
  }
}
