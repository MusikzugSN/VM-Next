import { Inject, Injectable } from '@nestjs/common';
import type { Retention } from '@vm-web/shared';
import { AuditRecorder } from '../members-core/audit/audit-recorder';
import { RetentionRepository } from './retention.repository';

export const RETENTION_AUDIT_BLOCK = 'retention';

@Injectable()
export class RetentionService {
  constructor(
    @Inject(RetentionRepository) private readonly repo: RetentionRepository,
    @Inject(AuditRecorder) private readonly audit: AuditRecorder,
  ) {}

  get(): Promise<Retention> {
    return this.repo.get();
  }

  async save(retention: Retention): Promise<Retention> {
    const before = await this.repo.save(retention);
    this.audit.diff(before, retention);
    return retention;
  }
}
