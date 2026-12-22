import { Inject, Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { addMonths } from '@vm-web/shared';
import { AppConfig } from '../config/app-config.service';
import { RetentionService } from '../member-settings/retention.service';
import { AuditRecorder, type RecordedChange } from '../members-core/audit/audit-recorder';
import { AuditRepository } from '../members-core/audit/audit.repository';
import { MemberScopeService } from '../members-core/member-scope.service';
import { ArchiveService } from './archive.service';
import { AuditViewRepository } from './audit-view.repository';
import { ChangeRequestsRepository } from './change-requests.repository';

export const MAINTENANCE_ACTOR = 'VM-Web';
export const MAINTENANCE_AUDIT_BLOCK = 'maintenance';
const INTERVAL_MS = 60 * 60 * 1000;

export type MaintenanceTask = (today: string) => Promise<number>;

export interface MaintenanceResult {
  extra: Record<string, number>;
  reduced: number;
  applied: number;
  pruned: number;
}

@Injectable()
export class MaintenanceService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(MaintenanceService.name);
  private timer: NodeJS.Timeout | null = null;
  private lastRunOn: string | null = null;
  private readonly tasks = new Map<string, MaintenanceTask>();

  constructor(
    @Inject(ArchiveService) private readonly archive: ArchiveService,
    @Inject(ChangeRequestsRepository) private readonly changes: ChangeRequestsRepository,
    @Inject(AuditViewRepository) private readonly auditView: AuditViewRepository,
    @Inject(AuditRepository) private readonly audit: AuditRepository,
    @Inject(AuditRecorder) private readonly recorder: AuditRecorder,
    @Inject(RetentionService) private readonly retention: RetentionService,
    @Inject(MemberScopeService) private readonly scope: MemberScopeService,
    @Inject(AppConfig) private readonly config: AppConfig,
  ) {}

  onApplicationBootstrap(): void {
    if (this.config.get('NODE_ENV') === 'test') return;
    this.timer = setInterval(() => void this.tick(), INTERVAL_MS);
    this.timer.unref();
    void this.tick();
  }

  register(name: string, task: MaintenanceTask): void {
    this.tasks.set(name, task);
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  private async tick(): Promise<void> {
    const today = this.scope.today();
    if (this.lastRunOn === today) return;
    try {
      const result = await this.run(today);
      this.lastRunOn = today;
      this.logger.log(`maintenance ${today}: reduced ${result.reduced}, applied ${result.applied}, pruned ${result.pruned} ${JSON.stringify(result.extra)}`);
    } catch (error) {
      this.logger.error('maintenance failed', error instanceof Error ? error.stack : String(error));
    }
  }

  async run(today: string): Promise<MaintenanceResult> {
    let reduced = 0;
    for (const memberId of await this.archive.dueForReduction(today)) {
      if (await this.archive.reduce(memberId, today)) {
        reduced++;
        await this.record([{ field: 'member.reduced', oldValue: null, newValue: today, memberId }]);
      }
    }
    let applied = 0;
    for (const id of await this.changes.scheduledDue(today)) {
      const result = await this.changes.decide(id, { kind: 'apply', today }, { userId: null, name: MAINTENANCE_ACTOR });
      if (result.status !== 'applied') continue;
      applied++;
      const changes: RecordedChange[] = [];
      this.recorder.run(changes, () => this.recorder.diff(result.before, result.row.changes, { memberId: result.row.memberId }));
      await this.record(changes);
    }
    const { auditMonths } = await this.retention.get();
    const pruned = await this.auditView.prune(new Date(`${addMonths(today, -auditMonths)}T00:00:00Z`));
    const extra: Record<string, number> = {};
    for (const [name, task] of this.tasks) extra[name] = await task(today);
    return { extra, reduced, applied, pruned };
  }

  private record(changes: readonly RecordedChange[]): Promise<void> {
    return this.audit.insert(
      changes.map((c) => ({ kind: 'change' as const, userId: null, userName: MAINTENANCE_ACTOR, memberId: c.memberId ?? null, block: MAINTENANCE_AUDIT_BLOCK, field: c.field, oldValue: c.oldValue, newValue: c.newValue })),
    );
  }
}
