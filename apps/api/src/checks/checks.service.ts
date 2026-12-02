import { Inject, Injectable } from '@nestjs/common';
import {
  addDays,
  ageOn,
  DEADLINE_WINDOW_DAYS,
  EXITED_STATUS_KEY,
  isMinorOn,
  memberMasterFieldsSchema,
  latestPerType,
  qualificationStateOn,
  REQUIRED_MEMBER_FIELDS,
  type ChecksSummaryResponse,
  type DataQualityResponse,
  type DeadlinesResponse,
  type MemberNavCountsResponse,
} from '@vm-web/shared';
import type { AccessContext } from '../access/access-context';
import { ProblemException } from '../common/problem-details/problem.exception';
import type { SQL } from 'drizzle-orm';
import { members } from '../db/schema';
import { ConsentRepository } from '../members-core/consents/consent.repository';
import { StatuteService } from '../member-settings/statute.service';
import { MemberScopeService } from '../members-core/member-scope.service';
import { MembershipsService } from '../memberships/memberships.service';
import { ChecksRepository } from './checks.repository';

const emailSchema = memberMasterFieldsSchema.shape.email;
const DEFAULT_REMINDER_MONTHS = 2;

@Injectable()
export class ChecksService {
  constructor(
    @Inject(ChecksRepository) private readonly repo: ChecksRepository,
    @Inject(MembershipsService) private readonly memberships: MembershipsService,
    @Inject(MemberScopeService) private readonly scope: MemberScopeService,
    @Inject(StatuteService) private readonly statute: StatuteService,
    @Inject(ConsentRepository) private readonly consents: ConsentRepository,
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
    return { items: await this.qualityItems(this.scope.condition(access, 'member.write', members.id)) };
  }

  async qualityItems(condition: SQL): Promise<DataQualityResponse['items']> {
    const today = this.scope.today();
    const rows = await this.repo.qualityRows(condition, today, EXITED_STATUS_KEY);
    const typeIds = (await this.consents.types()).filter((t) => t.archivedAt === null).map((t) => t.id);
    const decided = new Set((await this.consents.latestDecisions(rows.map((r) => r.id), typeIds)).map((d) => `${d.memberId}/${d.consentTypeId}`));
    const items: DataQualityResponse['items'] = [];
    for (const row of rows) {
      const member = { id: row.id, name: `${row.firstName} ${row.lastName}` };
      const missing = REQUIRED_MEMBER_FIELDS.filter((field) => !row[field]);
      if (missing.length) items.push({ id: `missing-fields.${row.id}`, kind: 'missing-fields', member, fields: missing, target: 'master-data' });
      if (row.email && !emailSchema.safeParse(row.email).success) items.push({ id: `invalid-email.${row.id}`, kind: 'invalid-email', member, fields: [], target: 'master-data' });
      if (isMinorOn(row.birthDate, today) && Number(row.guardians) === 0) items.push({ id: `minor-without-guardian.${row.id}`, kind: 'minor-without-guardian', member, fields: [], target: 'master-data' });
      if (!Number(row.hasMembership)) items.push({ id: `no-membership.${row.id}`, kind: 'no-membership', member, fields: [], target: 'membership' });
      if (typeIds.some((typeId) => !decided.has(`${row.id}/${typeId}`))) items.push({ id: `open-consents.${row.id}`, kind: 'open-consents', member, fields: [], target: 'privacy' });
    }
    return items;
  }

  async deadlines(access: AccessContext): Promise<DeadlinesResponse> {
    this.assertWrite(access);
    return { items: await this.deadlineItems(access, this.scope.condition(access, 'member.write', members.id)) };
  }

  async deadlineItems(access: AccessContext, writable: SQL): Promise<DeadlinesResponse['items']> {
    const today = this.scope.today();
    const content = await this.statute.at(today);
    const rows = await this.repo.proofRows(writable, today, addDays(today, DEADLINE_WINDOW_DAYS), EXITED_STATUS_KEY);
    const qualifications = latestPerType(await this.repo.qualificationRows(writable, today, EXITED_STATUS_KEY), (r) => `${r.memberId}.${r.typeId}`).flatMap((row) => {
      const state = qualificationStateOn(row.validUntil, row.reminderMonths ?? DEFAULT_REMINDER_MONTHS, today);
      if (state === 'valid' || !row.validUntil) return [];
      return [
        {
          id: `qualification.${row.memberId}.${row.typeId}`,
          kind: 'qualification' as const,
          member: { id: row.memberId, name: `${row.firstName} ${row.lastName}` },
          label: row.typeName,
          dueOn: row.validUntil,
          state,
          target: 'honors' as const,
        },
      ];
    });
    const criminal = access.has('member.criminal-record')
      ? (await this.repo.criminalRecordRows(writable, today, addDays(today, DEADLINE_WINDOW_DAYS), EXITED_STATUS_KEY)).map((row) => ({
          id: `criminal-record.${row.memberId}`,
          kind: 'criminal-record' as const,
          member: { id: row.memberId, name: `${row.firstName} ${row.lastName}` },
          label: null,
          dueOn: row.resubmitOn,
          state: row.resubmitOn < today ? ('expired' as const) : ('expiring' as const),
          target: 'honors' as const,
        }))
      : [];
    const proofs = rows.flatMap((row) => {
      if (!row.proofUntil) return [];
      if (row.birthDate && ageOn(row.birthDate, today) >= content.ageLimits.trainingUntil) return [];
        return [
          {
            id: `training-proof.${row.id}`,
            kind: 'training-proof' as const,
            member: { id: row.id, name: `${row.firstName} ${row.lastName}` },
            label: null,
            dueOn: row.proofUntil,
            state: row.proofUntil < today ? ('expired' as const) : ('expiring' as const),
            target: 'membership' as const,
          },
        ];
      });
    return [...proofs, ...qualifications, ...criminal].sort((a, b) => a.dueOn.localeCompare(b.dueOn));
  }

  private assertWrite(access: AccessContext): void {
    if (!access.anyEnsemble.has('member.write')) throw ProblemException.forbidden();
  }
}
