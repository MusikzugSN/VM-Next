import { Inject, Injectable } from '@nestjs/common';
import {
  qualificationStateOn,
  type AddCriminalRecordNoteBody,
  type AddOfficeBody,
  type AddQualificationBody,
  type CriminalRecordNotesResponse,
  type MemberOfficesResponse,
  type MemberQualificationsResponse,
  type UpdateQualificationBody,
} from '@vm-web/shared';
import type { AccessContext } from '../access/access-context';
import type { AccessUser } from '../access/access.repository';
import { ProblemException } from '../common/problem-details/problem.exception';
import { AuditRecorder } from '../members-core/audit/audit-recorder';
import { MemberScopeService } from '../members-core/member-scope.service';
import { MemberAchievementsRepository } from './member-achievements.repository';

@Injectable()
export class MemberAchievementsService {
  constructor(
    @Inject(MemberAchievementsRepository) private readonly repo: MemberAchievementsRepository,
    @Inject(MemberScopeService) private readonly scope: MemberScopeService,
    @Inject(AuditRecorder) private readonly audit: AuditRecorder,
  ) {}

  async qualifications(memberId: string): Promise<MemberQualificationsResponse> {
    const today = this.scope.today();
    const rows = await this.repo.qualifications(memberId);
    const types = await this.repo.activeTypes();
    return {
      items: rows.map(({ qualification: q, type }) => ({
        id: q.id,
        type: { id: type.id, name: type.name, category: type.category },
        acquiredOn: q.acquiredOn,
        validUntil: q.validUntil,
        state: qualificationStateOn(q.validUntil, type.reminderMonths, today),
      })),
      types: types.map((t) => ({ id: t.id, name: t.name, category: t.category, expires: t.expires, validityMonths: t.validityMonths })),
      today,
    };
  }

  async addQualification(memberId: string, body: AddQualificationBody): Promise<MemberQualificationsResponse> {
    if ((await this.repo.addQualification(memberId, body)) === 'unknown-type') throw ProblemException.validation([{ path: '/body/typeId', code: 'invalid_value' }]);
    const name = await this.repo.typeName(body.typeId);
    this.audit.diff(null, { acquiredOn: body.acquiredOn, validUntil: body.validUntil }, { prefix: `qualification.${name}` });
    return this.qualifications(memberId);
  }

  async updateQualification(memberId: string, id: string, body: UpdateQualificationBody): Promise<MemberQualificationsResponse> {
    const before = await this.repo.updateQualification(memberId, id, body);
    if (!before) throw ProblemException.notFound();
    const name = await this.repo.typeName(before.typeId);
    this.audit.diff({ acquiredOn: before.acquiredOn, validUntil: before.validUntil }, { acquiredOn: body.acquiredOn, validUntil: body.validUntil }, { prefix: `qualification.${name}` });
    return this.qualifications(memberId);
  }

  async removeQualification(memberId: string, id: string): Promise<MemberQualificationsResponse> {
    const before = await this.repo.removeQualification(memberId, id);
    if (!before) throw ProblemException.notFound();
    const name = await this.repo.typeName(before.typeId);
    this.audit.diff({ acquiredOn: before.acquiredOn, validUntil: before.validUntil }, null, { prefix: `qualification.${name}` });
    return this.qualifications(memberId);
  }

  async criminalRecordNotes(access: AccessContext, memberId: string): Promise<CriminalRecordNotesResponse> {
    const today = this.scope.today();
    if (!access.has('member.criminal-record-read')) return { allowed: false, items: [], today };
    const rows = await this.repo.criminalRecordNotes(memberId);
    return {
      allowed: true,
      items: rows.map((r) => ({ id: r.id, inspectedOn: r.inspectedOn, inspectedBy: r.inspectedBy, issuedOn: r.issuedOn, resubmitOn: r.resubmitOn, recordedBy: r.recordedByName })),
      today,
    };
  }

  async addCriminalRecordNote(access: AccessContext, user: AccessUser, memberId: string, body: AddCriminalRecordNoteBody): Promise<CriminalRecordNotesResponse> {
    await this.repo.addCriminalRecordNote(memberId, { ...body, recordedBy: user.id, recordedByName: user.name });
    this.audit.diff(null, { ...body }, { prefix: 'criminalRecord' });
    return this.criminalRecordNotes(access, memberId);
  }

  async offices(memberId: string): Promise<MemberOfficesResponse> {
    const today = this.scope.today();
    const rows = await this.repo.offices(memberId);
    return {
      items: rows.map((o) => ({ id: o.id, name: o.name, validFrom: o.validFrom, validTo: o.validTo, current: o.validFrom <= today && (o.validTo === null || o.validTo >= today) })),
      suggestions: await this.repo.officeNames(),
      today,
    };
  }

  async addOffice(memberId: string, body: AddOfficeBody): Promise<MemberOfficesResponse> {
    await this.repo.addOffice(memberId, body);
    this.audit.diff(null, { validFrom: body.validFrom, validTo: body.validTo }, { prefix: `office.${body.name}` });
    return this.offices(memberId);
  }

  async endOffice(memberId: string, officeId: string, validTo: string): Promise<MemberOfficesResponse> {
    const before = await this.repo.endOffice(memberId, officeId, validTo);
    if (before === 'not-found') throw ProblemException.notFound();
    if (before === 'invalid-date') throw ProblemException.validation([{ path: '/body/validTo', code: 'too_small' }]);
    this.audit.change({ field: `office.${before.name}.validTo`, oldValue: before.validTo, newValue: validTo });
    return this.offices(memberId);
  }

  async removeOffice(memberId: string, officeId: string): Promise<MemberOfficesResponse> {
    const before = await this.repo.removeOffice(memberId, officeId);
    if (!before) throw ProblemException.notFound();
    this.audit.diff({ validFrom: before.validFrom, validTo: before.validTo }, null, { prefix: `office.${before.name}` });
    return this.offices(memberId);
  }
}
