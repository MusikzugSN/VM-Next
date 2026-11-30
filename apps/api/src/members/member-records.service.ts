import { Inject, Injectable } from '@nestjs/common';
import {
  isMinorOn,
  type ChangeEnsemblesBody,
  type GuardianInput,
  type MemberEnsemblesResponse,
  type MemberMasterDataResponse,
  type MemberMasterFields,
  type UpdateEmergencyContactsBody,
} from '@vm-web/shared';
import type { AccessContext } from '../access/access-context';
import { ProblemException } from '../common/problem-details/problem.exception';
import { members } from '../db/schema';
import { AuditRecorder } from '../members-core/audit/audit-recorder';
import { MemberScopeService } from '../members-core/member-scope.service';
import { fullName } from './member-display';
import { masterFieldsOf, MemberRecordsRepository } from './member-records.repository';
import { MembersRepository } from './members.repository';

@Injectable()
export class MemberRecordsService {
  constructor(
    @Inject(MemberRecordsRepository)
    private readonly repo: MemberRecordsRepository,
    @Inject(MembersRepository) private readonly members: MembersRepository,
    @Inject(MemberScopeService) private readonly scope: MemberScopeService,
    @Inject(AuditRecorder) private readonly audit: AuditRecorder,
  ) {}

  async masterData(access: AccessContext, memberId: string): Promise<MemberMasterDataResponse> {
    const row = await this.repo.member(memberId);
    if (!row) throw ProblemException.notFound();
    const [guardians, wards, emergencyContacts] = await Promise.all([this.repo.guardians(memberId), this.repo.wards(memberId), this.repo.emergencyContacts(memberId)]);
    const visible = await this.members.visibleIds(this.scope.condition(access, 'member.read', members.id), [
      ...guardians.flatMap((g) => (g.guardianMemberId ? [g.guardianMemberId] : [])),
      ...wards.map((w) => w.id),
    ]);
    const fields = masterFieldsOf(row);
    return {
      ...fields,
      id: row.id,
      memberNumber: row.memberNumber,
      isMinor: isMinorOn(fields.birthDate, this.scope.today()),
      guardians: guardians.map((g) => ({
        id: g.id,
        memberId: g.guardianMemberId && visible.has(g.guardianMemberId) ? g.guardianMemberId : null,
        name: `${g.memberFirstName ?? g.firstName ?? ''} ${g.memberLastName ?? g.lastName ?? ''}`.trim(),
        phone: g.guardianMemberId ? g.memberPhone : g.phone,
        email: g.guardianMemberId ? g.memberEmail : g.email,
        isMember: g.guardianMemberId !== null,
      })),
      wards: wards.filter((w) => visible.has(w.id)).map((w) => ({ id: w.id, name: fullName(w) })),
      emergencyContacts,
    };
  }

  async updateMasterData(access: AccessContext, memberId: string, fields: MemberMasterFields): Promise<MemberMasterDataResponse> {
    const result = await this.repo.updateMasterData(memberId, fields, this.scope.today());
    if (result === 'not-found') throw ProblemException.notFound();
    if (result === 'guardian-required') throw ProblemException.conflict('guardian-required', 'A minor needs at least one guardian');
    this.audit.diff(result.before, fields);
    return this.masterData(access, memberId);
  }

  async addGuardian(access: AccessContext, memberId: string, input: GuardianInput): Promise<MemberMasterDataResponse> {
    if (input.kind === 'member') {
      const visible = await this.members.visibleIds(this.scope.condition(access, 'member.read', members.id), [input.memberId]);
      if (!visible.has(input.memberId)) throw ProblemException.validation([{ path: '/body/memberId', code: 'invalid_value' }], 'Guardian not visible');
    }
    const guardian =
      input.kind === 'member'
        ? { memberId: input.memberId }
        : {
            firstName: input.firstName,
            lastName: input.lastName,
            phone: input.phone,
            email: input.email,
          };
    const result = await this.repo.addGuardian(memberId, guardian);
    if (result === 'not-found') throw ProblemException.notFound();
    if (result === 'duplicate') throw ProblemException.conflict('conflict', 'Guardian already linked');
    const data = await this.masterData(access, memberId);
    this.audit.change({
      field: 'guardians',
      oldValue: null,
      newValue: data.guardians.at(-1)?.name ?? null,
    });
    return data;
  }

  async removeGuardian(access: AccessContext, memberId: string, relationId: string): Promise<MemberMasterDataResponse> {
    const result = await this.repo.removeGuardian(memberId, relationId, this.scope.today());
    if (result === 'not-found') throw ProblemException.notFound();
    if (result === 'guardian-required') throw ProblemException.conflict('guardian-required', 'Last guardian of a minor');
    this.audit.change({
      field: 'guardians',
      oldValue: result.removed.name,
      newValue: null,
    });
    return this.masterData(access, memberId);
  }

  async updateEmergencyContacts(access: AccessContext, memberId: string, body: UpdateEmergencyContactsBody): Promise<MemberMasterDataResponse> {
    const result = await this.repo.replaceEmergencyContacts(memberId, body.items);
    if (result === 'not-found') throw ProblemException.notFound();
    this.audit.diff({ emergencyContacts: result.before.length ? result.before : null }, { emergencyContacts: body.items.length ? body.items : null });
    return this.masterData(access, memberId);
  }

  async ensembles(access: AccessContext, memberId: string): Promise<MemberEnsemblesResponse> {
    const rows = await this.repo.ensembleAssignments(memberId, this.scope.today());
    return {
      items: rows.map((r) => ({
        id: r.id,
        ensemble: {
          id: r.ensembleId,
          name: access.ensembleName(r.ensembleId) ?? '',
        },
        validFrom: r.validFrom,
        validTo: r.validTo,
        own: access.has('member.write', r.ensembleId),
      })),
      options: await this.members.ensembleOptions(access.ensemblesWith('member.write')),
    };
  }

  async changeEnsembles(access: AccessContext, memberId: string, body: ChangeEnsemblesBody): Promise<MemberEnsemblesResponse> {
    const ownActive = new Set((await this.members.ensembleOptions(access.ensemblesWith('member.write'))).map((e) => e.id));
    if (body.add.some((id) => !ownActive.has(id)) || body.remove.some((id) => !access.has('member.write', id))) {
      throw ProblemException.forbidden('Only own member.write ensembles can be changed');
    }
    const changes = await this.repo.changeEnsembles(memberId, body.add, body.remove, body.date, this.scope.today());
    if (changes === 'not-found') throw ProblemException.notFound();
    for (const change of changes) {
      const name = access.ensembleName(change.ensembleId) ?? change.ensembleId;
      this.audit.change(
        change.kind === 'added'
          ? {
              field: `ensembles.${name}`,
              oldValue: null,
              newValue: `from ${body.date}`,
            }
          : {
              field: `ensembles.${name}`,
              oldValue: 'assigned',
              newValue: change.kind === 'ended' ? `until before ${body.date}` : null,
            },
      );
    }
    return this.ensembles(access, memberId);
  }
}
