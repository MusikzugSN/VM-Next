import { Inject, Injectable } from '@nestjs/common';
import { addDays, addYears, type ArchiveQuery, type ArchiveResponse } from '@vm-web/shared';
import type { AccessContext } from '../access/access-context';
import { mayOnMember } from '../access/member-visibility';
import { ProblemException } from '../common/problem-details/problem.exception';
import { members } from '../db/schema';
import { RetentionService } from '../member-settings/retention.service';
import { StatuteService } from '../member-settings/statute.service';
import { AuditRecorder } from '../members-core/audit/audit-recorder';
import { MemberAccessRepository } from '../members-core/member-access.repository';
import { MemberScopeService } from '../members-core/member-scope.service';
import { ArchiveRepository } from './archive.repository';

export function reducesOn(exitedFrom: string, archiveYears: number): string {
  return addYears(addDays(exitedFrom, -1), archiveYears);
}

@Injectable()
export class ArchiveService {
  constructor(
    @Inject(ArchiveRepository) private readonly repo: ArchiveRepository,
    @Inject(RetentionService) private readonly retention: RetentionService,
    @Inject(StatuteService) private readonly statute: StatuteService,
    @Inject(MemberAccessRepository) private readonly memberAccess: MemberAccessRepository,
    @Inject(MemberScopeService) private readonly scope: MemberScopeService,
    @Inject(AuditRecorder) private readonly audit: AuditRecorder,
  ) {}

  async list(access: AccessContext, query: ArchiveQuery): Promise<ArchiveResponse> {
    if (!access.anyEnsemble.has('member.read')) throw ProblemException.forbidden();
    const today = this.scope.today();
    const settings = await this.retention.get();
    const content = await this.statute.at(today);
    const rows = await this.repo.exited(this.scope.condition(access, 'member.read', members.id), today);
    const items = [];
    for (const row of rows) {
      const due = reducesOn(row.exit.validFrom, settings.archiveYears);
      if (query.reducesWithinDays !== undefined && (row.reducedAt || due > addDays(today, query.reducesWithinDays))) continue;
      const ensembleIds = (await this.memberAccess.activeEnsembleIds(row.id, today)) ?? [];
      items.push({
        id: row.id,
        name: `${row.firstName} ${row.lastName}`,
        entryDate: row.entryDate,
        exitDate: addDays(row.exit.validFrom, -1),
        reason: row.exit.reasonKey ? { key: row.exit.reasonKey, name: content.exitReasons.find((r) => r.key === row.exit.reasonKey)?.name ?? row.exit.reasonKey } : null,
        ensembles: row.ensembles,
        reducesOn: due,
        reducedOn: row.reducedAt ? row.reducedAt.toISOString().slice(0, 10) : null,
        canDelete: mayOnMember(access, 'member.delete', ensembleIds),
      });
    }
    return { items, archiveYears: settings.archiveYears, keepOffices: settings.keepOffices, today };
  }

  async reduceNow(memberId: string): Promise<void> {
    const today = this.scope.today();
    const settings = await this.retention.get();
    const result = await this.repo.reduce(memberId, settings.keepOffices, today);
    if (result === 'not-exited') throw ProblemException.conflict('conflict', 'Only exited members can be reduced');
    if (result === 'already-reduced') throw ProblemException.conflict('conflict', 'Already reduced');
    this.audit.change({ field: 'member.reduced', oldValue: null, newValue: today });
  }

  async dueForReduction(today: string): Promise<string[]> {
    const settings = await this.retention.get();
    return (await this.repo.exited(undefined, today)).filter((r) => !r.reducedAt && reducesOn(r.exit.validFrom, settings.archiveYears) <= today).map((r) => r.id);
  }

  async reduce(memberId: string, today: string): Promise<boolean> {
    return (await this.repo.reduce(memberId, (await this.retention.get()).keepOffices, today)) === 'reduced';
  }
}
