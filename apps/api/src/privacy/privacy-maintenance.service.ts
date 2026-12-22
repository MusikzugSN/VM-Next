import { Inject, Injectable } from '@nestjs/common';
import { addMonths } from '@vm-web/shared';
import { MaintenanceService } from '../maintenance/maintenance.service';
import { RetentionService } from '../member-settings/retention.service';
import { AuditRecorder, type RecordedChange } from '../members-core/audit/audit-recorder';
import { AuditRepository } from '../members-core/audit/audit.repository';
import { ArchiveService } from './archive.service';
import { AuditViewRepository } from './audit-view.repository';
import { ChangeRequestsRepository } from './change-requests.repository';

const MAINTENANCE_ACTOR = 'VM-Web';
const MAINTENANCE_AUDIT_BLOCK = 'maintenance';

@Injectable()
export class PrivacyMaintenanceService {
  constructor(
    @Inject(MaintenanceService) maintenance: MaintenanceService,
    @Inject(ArchiveService) private readonly archive: ArchiveService,
    @Inject(ChangeRequestsRepository) private readonly changes: ChangeRequestsRepository,
    @Inject(AuditViewRepository) private readonly auditView: AuditViewRepository,
    @Inject(AuditRepository) private readonly audit: AuditRepository,
    @Inject(AuditRecorder) private readonly recorder: AuditRecorder,
    @Inject(RetentionService) private readonly retention: RetentionService,
  ) {
    maintenance.register('membersReduced', (today) => this.reduceMembers(today));
    maintenance.register('changeRequestsApplied', (today) => this.applyChangeRequests(today));
    maintenance.register('auditEntriesPruned', (today) => this.pruneAudit(today));
  }

  private async reduceMembers(today: string): Promise<number> {
    let reduced = 0;
    for (const memberId of await this.archive.dueForReduction(today)) {
      if (!(await this.archive.reduce(memberId, today))) continue;
      reduced++;
      await this.record([{ field: 'member.reduced', oldValue: null, newValue: today, memberId }]);
    }
    return reduced;
  }

  private async applyChangeRequests(today: string): Promise<number> {
    let applied = 0;
    for (const id of await this.changes.scheduledDue(today)) {
      const result = await this.changes.decide(id, { kind: 'apply', today }, { userId: null, name: MAINTENANCE_ACTOR });
      if (result.status !== 'applied') continue;
      applied++;
      const changes: RecordedChange[] = [];
      this.recorder.run(changes, () => this.recorder.diff(result.before, result.row.changes, { memberId: result.row.memberId }));
      await this.record(changes);
    }
    return applied;
  }

  private async pruneAudit(today: string): Promise<number> {
    const { auditMonths } = await this.retention.get();
    return this.auditView.prune(new Date(`${addMonths(today, -auditMonths)}T00:00:00Z`));
  }

  private record(changes: readonly RecordedChange[]): Promise<void> {
    return this.audit.insert(
      changes.map((c) => ({ kind: 'change' as const, userId: null, userName: MAINTENANCE_ACTOR, memberId: c.memberId ?? null, block: MAINTENANCE_AUDIT_BLOCK, field: c.field, oldValue: c.oldValue, newValue: c.newValue })),
    );
  }
}
