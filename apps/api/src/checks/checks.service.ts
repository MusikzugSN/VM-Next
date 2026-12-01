import { Inject, Injectable } from '@nestjs/common';
import {
  addDays,
  ageOn,
  DEADLINE_WINDOW_DAYS,
  EXITED_STATUS_KEY,
  isMinorOn,
  memberMasterFieldsSchema,
  REQUIRED_MEMBER_FIELDS,
  type ChecksSummaryResponse,
  type DataQualityResponse,
  type DeadlinesResponse,
  type MemberNavCountsResponse,
} from '@vm-web/shared';
import type { AccessContext } from '../access/access-context';
import { ProblemException } from '../common/problem-details/problem.exception';
import { members } from '../db/schema';
import { StatuteService } from '../member-settings/statute.service';
import { MemberScopeService } from '../members-core/member-scope.service';
import { MembershipsService } from '../memberships/memberships.service';
import { ChecksRepository } from './checks.repository';

const emailSchema = memberMasterFieldsSchema.shape.email;

@Injectable()
export class ChecksService {
  constructor(
    @Inject(ChecksRepository) private readonly repo: ChecksRepository,
    @Inject(MembershipsService) private readonly memberships: MembershipsService,
    @Inject(MemberScopeService) private readonly scope: MemberScopeService,
    @Inject(StatuteService) private readonly statute: StatuteService,
  ) {}

  async summary(access: AccessContext): Promise<ChecksSummaryResponse> {
    this.assertWrite(access);
    const [yearEnd, quality, deadlines] = await Promise.all([this.memberships.yearEnd(access), this.dataQuality(access), this.deadlines(access)]);
    return {
      yearEnd: { active: yearEnd.active, activeFrom: yearEnd.activeFrom, referenceDay: yearEnd.referenceDay, count: yearEnd.items.length },
      dataQuality: quality.items.length,
      deadlines: deadlines.items.length,
    };
  }

  async navCounts(access: AccessContext): Promise<MemberNavCountsResponse> {
    if (!access.anyEnsemble.has('member.write')) return { checks: null };
    const summary = await this.summary(access);
    return { checks: summary.yearEnd.count + summary.dataQuality + summary.deadlines };
  }

  async dataQuality(access: AccessContext): Promise<DataQualityResponse> {
    this.assertWrite(access);
    const today = this.scope.today();
    const rows = await this.repo.qualityRows(this.scope.condition(access, 'member.write', members.id), today, EXITED_STATUS_KEY);
    const items: DataQualityResponse['items'] = [];
    for (const row of rows) {
      const member = { id: row.id, name: `${row.firstName} ${row.lastName}` };
      const missing = REQUIRED_MEMBER_FIELDS.filter((field) => !row[field]);
      if (missing.length) items.push({ id: `missing-fields.${row.id}`, kind: 'missing-fields', member, fields: missing, target: 'master-data' });
      if (row.email && !emailSchema.safeParse(row.email).success) items.push({ id: `invalid-email.${row.id}`, kind: 'invalid-email', member, fields: [], target: 'master-data' });
      if (isMinorOn(row.birthDate, today) && Number(row.guardians) === 0) items.push({ id: `minor-without-guardian.${row.id}`, kind: 'minor-without-guardian', member, fields: [], target: 'master-data' });
      if (!Number(row.hasMembership)) items.push({ id: `no-membership.${row.id}`, kind: 'no-membership', member, fields: [], target: 'membership' });
    }
    return { items };
  }

  async deadlines(access: AccessContext): Promise<DeadlinesResponse> {
    this.assertWrite(access);
    const today = this.scope.today();
    const content = await this.statute.at(today);
    const rows = await this.repo.proofRows(this.scope.condition(access, 'member.write', members.id), today, addDays(today, DEADLINE_WINDOW_DAYS), EXITED_STATUS_KEY);
    return {
      items: rows.flatMap((row) => {
        if (!row.proofUntil) return [];
        if (row.birthDate && ageOn(row.birthDate, today) >= content.ageLimits.trainingUntil) return [];
        return [
          {
            id: `training-proof.${row.id}`,
            kind: 'training-proof' as const,
            member: { id: row.id, name: `${row.firstName} ${row.lastName}` },
            dueOn: row.proofUntil,
            state: row.proofUntil < today ? ('expired' as const) : ('expiring' as const),
            target: 'membership' as const,
          },
        ];
      }),
    };
  }

  private assertWrite(access: AccessContext): void {
    if (!access.anyEnsemble.has('member.write')) throw ProblemException.forbidden();
  }
}
