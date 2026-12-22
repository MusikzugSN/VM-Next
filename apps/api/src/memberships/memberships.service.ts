import { Inject, Injectable } from '@nestjs/common';
import {
  addDays,
  ageOn,
  EXITED_STATUS_KEY,
  limitBreaches,
  nextReferenceDay,
  occupancyOf,
  referenceDayFor,
  proofApplies,
  roleOn,
  suggestedProofUntil,
  yearEndActiveFrom,
  type AddPersonBody,
  type ChangeModelBody,
  type CreateMembershipBody,
  type GroupSearchQuery,
  type GroupSearchResponse,
  type LimitBreach,
  type MemberMembershipResponse,
  type MembershipDetail,
  type MembershipPerson,
  type OverrideLimitBody,
  type Payer,
  type RecordTrainingProofBody,
  type RemovePersonBody,
  type SetPayerBody,
  type StatuteContent,
  type YearEndAction,
  type YearEndCase,
  type YearEndResponse,
} from '@vm-web/shared';
import type { AccessContext } from '../access/access-context';
import { ProblemException } from '../common/problem-details/problem.exception';
import { members } from '../db/schema';
import { CheckSettingsService } from '../member-settings/check-settings.service';
import { StatuteService } from '../member-settings/statute.service';
import { AuditRecorder } from '../members-core/audit/audit-recorder';
import { MemberScopeService } from '../members-core/member-scope.service';
import { currentContext, exceedsAt, modelAt, modelRef, modelRefs, occupancyAt, personsAt, personsFrom, proofOf, roleAt, statusAt, violationCases, yearEndCases, type YearEndContext } from './membership-evaluation';
import { MembershipsRepository, type MembershipRecord, type PersonEntry, type Visibility } from './memberships.repository';

function fullName(p: Pick<PersonEntry, 'firstName' | 'lastName'>): string {
  return `${p.firstName} ${p.lastName}`;
}

function limitProblem(breaches: readonly LimitBreach[]): ProblemException {
  return new ProblemException(
    409,
    'membership-limit-exceeded',
    'Membership limit exceeded',
    breaches.map((b) => ({ path: `/occupancy/${b}`, code: 'too_big' })),
  );
}

function current(persons: readonly PersonEntry[], today: string): PersonEntry[] {
  return persons.filter((p) => p.validTo === null || p.validTo >= today);
}

@Injectable()
export class MembershipsService {
  constructor(
    @Inject(MembershipsRepository) private readonly repo: MembershipsRepository,
    @Inject(MemberScopeService) private readonly scope: MemberScopeService,
    @Inject(StatuteService) private readonly statute: StatuteService,
    @Inject(CheckSettingsService) private readonly settings: CheckSettingsService,
    @Inject(AuditRecorder) private readonly audit: AuditRecorder,
  ) {}

  visibility(access: AccessContext): Visibility {
    return {
      readable: this.scope.condition(access, 'member.read', members.id),
      writable: this.scope.condition(access, 'member.write', members.id),
    };
  }

  async yearEndContext(): Promise<YearEndContext & { active: boolean; activeFrom: string }> {
    const today = this.scope.today();
    const now = await this.statute.at(today);
    const referenceDay = nextReferenceDay(today, now.ageLimits.referenceDate);
    const next = await this.statute.at(referenceDay);
    const activeFrom = yearEndActiveFrom(today, now.ageLimits.referenceDate, (await this.settings.get()).yearEndCheckFrom);
    return { today, now, next, referenceDay, exitedKey: EXITED_STATUS_KEY, active: today >= activeFrom, activeFrom };
  }

  async detail(access: AccessContext, membershipId: string): Promise<MembershipDetail> {
    this.assertAny(access, 'member.read');
    const record = await this.visibleRecord(access, membershipId);
    const detail = await this.build(record, await this.yearEndContext());
    this.audit.subjects(record.persons.filter((p) => p.readable).map((p) => p.memberId));
    return detail;
  }

  async forMember(access: AccessContext, memberId: string): Promise<MemberMembershipResponse> {
    const ctx = await this.yearEndContext();
    const membershipId = await this.repo.currentOf(memberId, ctx.today);
    const [record] = membershipId ? await this.repo.records([membershipId], this.visibility(access)) : [];
    const member = await this.repo.member(memberId);
    if (!member) throw ProblemException.notFound();
    const canWrite = await this.isWritable(access, memberId);
    const proof = proofOf(member);
    const referenceDays = [referenceDayFor(ctx.today, ctx.now.ageLimits.referenceDate), ctx.referenceDay];
    const startsWithEntry = !!member.entryDate && member.entryDate <= ctx.today && !(await this.repo.hadMembership(memberId));
    this.audit.subjects([memberId, ...(record?.persons.filter((p) => p.readable).map((p) => p.memberId) ?? [])]);
    return {
      membership: record ? await this.build(record, ctx) : null,
      trainingProof: member.proofOn && member.proofUntil ? { provedOn: member.proofOn, until: member.proofUntil } : null,
      proofMonths: ctx.now.ageLimits.trainingProofMonths,
      proofApplicable: referenceDays.some((day) => proofApplies(member.birthDate, day, ctx.now.ageLimits, proof)),
      defaultFrom: startsWithEntry && member.entryDate ? member.entryDate : ctx.today,
      today: ctx.today,
      canWrite,
      models: modelRefs(ctx.now),
    };
  }

  async groupSearch(access: AccessContext, query: GroupSearchQuery): Promise<GroupSearchResponse> {
    this.assertAny(access, 'member.write');
    const date = query.date ?? this.scope.today();
    const content = await this.statute.at(date);
    const visibility = this.visibility(access);
    let birthDate = query.birthDate ?? null;
    let proof = null;
    if (query.memberId) {
      const member = await this.repo.member(query.memberId);
      if (!member || !(await this.isReadable(access, query.memberId))) throw ProblemException.validation([{ path: '/query/memberId', code: 'invalid_value' }]);
      birthDate = member.birthDate;
      proof = proofOf(member);
    }
    const role = roleOn(birthDate, referenceDayFor(date, content.ageLimits.referenceDate), content.ageLimits, proof);
    const groupKeys = content.models.filter((m) => m.group).map((m) => m.key);
    const ids = await this.repo.groupCandidates(visibility.readable, groupKeys, date, query.q || undefined, query.memberId, 20);
    const records = await this.repo.records(ids, visibility);
    const byId = new Map(records.map((r) => [r.id, r]));
    return {
      role,
      date,
      items: ids.flatMap((id) => {
        const record = byId.get(id);
        const model = record && content.models.find((m) => m.key === modelAt(record, date)?.modelKey);
        if (!record || !model?.group) return [];
        const persons = personsFrom(record, date, EXITED_STATUS_KEY);
        const occupancy = occupancyAt(persons, date, content, model.key, false);
        const after = occupancyOf([...persons.map((p) => roleAt(p, occupancy.referenceDay, content)), role]);
        const unique = [...new Map(persons.map((p) => [p.memberId, p])).values()];
        return [
          {
            membershipId: id,
            model: { key: model.key, name: model.name },
            names: unique.filter((p) => p.readable).map(fullName),
            hiddenCount: unique.filter((p) => !p.readable).length,
            adults: occupancy.adults,
            children: occupancy.children,
            maxAdults: model.group.maxAdults,
            maxChildren: model.group.maxChildren,
            fits: !!record.overrideReason || limitBreaches(model, after).length === 0,
          },
        ];
      }),
    };
  }

  async addPerson(access: AccessContext, membershipId: string, body: AddPersonBody): Promise<MembershipDetail> {
    this.assertAny(access, 'member.write');
    await this.writableRecord(access, membershipId);
    await this.assertPerson(access, body.memberId, '/body/memberId');
    await this.join(membershipId, body.memberId, body.from);
    return this.detailAfterChange(access, membershipId);
  }

  async join(membershipId: string, memberId: string, from: string): Promise<void> {
    const content = await this.statute.at(from);
    let breaches: LimitBreach[] = [];
    const result = await this.repo.addPerson({ membershipId, memberId, from, check: this.limitCheck(from, content, false, (b) => (breaches = b)) });
    this.throwJoinProblem(result.status, breaches);
    if (result.status === 'added') this.audit.change({ field: 'membership', oldValue: result.previousMembershipId, newValue: membershipId, memberId });
  }

  limitCheck(date: string, content: StatuteContent, ignoreOverride: boolean, report: (breaches: LimitBreach[]) => void) {
    return (record: MembershipRecord): 'ok' | 'limit-exceeded' => {
      if (!exceedsAt(record, date, content, EXITED_STATUS_KEY, { ignoreOverride })) return 'ok';
      const model = modelAt(record, date);
      report(occupancyAt(personsFrom(record, date, EXITED_STATUS_KEY), date, content, model?.modelKey, false).breaches);
      return 'limit-exceeded';
    };
  }

  throwJoinProblem(status: 'added' | 'not-found' | 'limit-exceeded' | 'overlap', breaches: readonly LimitBreach[]): void {
    if (status === 'not-found') throw ProblemException.notFound();
    if (status === 'limit-exceeded') throw limitProblem(breaches);
    if (status === 'overlap') throw ProblemException.conflict('membership-overlap', 'Person already belongs to a membership in this period');
  }

  async removePerson(access: AccessContext, userId: string, membershipId: string, body: RemovePersonBody): Promise<MembershipDetail> {
    this.assertAny(access, 'member.write');
    await this.visibleRecord(access, membershipId);
    await this.assertPerson(access, body.memberId, '/body/memberId');
    if (body.ownModelKey) {
      const content = await this.statute.at(addDays(body.to, 1));
      if (!content.models.some((m) => m.key === body.ownModelKey)) throw ProblemException.validation([{ path: '/body/ownModelKey', code: 'invalid_value' }]);
    }
    await this.leave(membershipId, body.memberId, body.to, body.ownModelKey, userId);
    return this.detailAfterChange(access, membershipId);
  }

  private async leave(membershipId: string, memberId: string, to: string, ownModelKey: string | null, userId: string): Promise<void> {
    const result = await this.repo.removePerson({ membershipId, memberId, to, own: ownModelKey ? { modelKey: ownModelKey, createdBy: userId } : null });
    if (result.status !== 'removed') {
      throw result.status === 'not-found' ? ProblemException.notFound() : ProblemException.validation([{ path: '/body/to', code: 'invalid_value' }]);
    }
    this.audit.change({ field: 'membership', oldValue: membershipId, newValue: result.ownMembershipId, memberId });
    this.audit.change({ field: 'membership.until', oldValue: null, newValue: to, memberId });
    if (ownModelKey) this.audit.change({ field: 'membership.model', oldValue: null, newValue: ownModelKey, memberId });
  }

  async changeModel(access: AccessContext, userId: string, membershipId: string, body: ChangeModelBody): Promise<MembershipDetail> {
    this.assertAny(access, 'member.write');
    const record = await this.writableRecord(access, membershipId);
    await this.switchModel(record, body.modelKey, body.from, userId);
    return this.detailAfterChange(access, membershipId);
  }

  private async switchModel(record: MembershipRecord, modelKey: string, from: string, userId: string): Promise<void> {
    const content = await this.statute.at(from);
    if (!content.models.some((m) => m.key === modelKey)) throw ProblemException.validation([{ path: '/body/modelKey', code: 'invalid_value' }]);
    let breaches: LimitBreach[] = [];
    const result = await this.repo.changeModel({ membershipId: record.id, modelKey, from, createdBy: userId, check: this.limitCheck(from, content, true, (b) => (breaches = b)) });
    if (result.status === 'unchanged') return;
    if (result.status !== 'changed') {
      if (result.status === 'not-found') throw ProblemException.notFound();
      if (result.status === 'invalid-date') throw ProblemException.validation([{ path: '/body/from', code: 'too_small' }]);
      throw limitProblem(breaches);
    }
    for (const person of this.auditPersons(record)) {
      this.audit.change({ field: 'membership.model', oldValue: result.before, newValue: modelKey, memberId: person });
      this.audit.change({ field: 'membership.modelFrom', oldValue: null, newValue: from, memberId: person });
    }
  }

  async setPayer(access: AccessContext, membershipId: string, body: SetPayerBody): Promise<MembershipDetail> {
    this.assertAny(access, 'member.write');
    const record = await this.writableRecord(access, membershipId);
    const today = this.scope.today();
    const active = current(record.persons, today);
    const options = await this.payerOptions(record, today);
    if (!options.some((o) => o.kind === body.kind && o.id === body.id)) throw ProblemException.validation([{ path: '/body/id', code: 'invalid_value' }]);
    const payer = body.kind === 'member' ? { memberId: body.id, relationId: null } : { memberId: null, relationId: body.id };
    const before = await this.repo.setPayer(membershipId, payer);
    if (before === 'not-found') throw ProblemException.notFound();
    for (const person of this.auditPersons({ ...record, persons: active })) {
      this.audit.change({ field: 'membership.payer', oldValue: before.memberId ?? before.relationId, newValue: body.id, memberId: person });
    }
    return this.detailAfterChange(access, membershipId);
  }

  async overrideLimit(access: AccessContext, userId: string, membershipId: string, body: OverrideLimitBody): Promise<MembershipDetail> {
    this.assertAny(access, 'member.write');
    const record = await this.writableRecord(access, membershipId);
    const result = await this.repo.overrideLimit(membershipId, body.reason, userId);
    if (result === 'not-found') throw ProblemException.notFound();
    for (const person of this.auditPersons(record)) this.audit.change({ field: 'membership.limitOverride', oldValue: result.before, newValue: body.reason, memberId: person });
    return this.detailAfterChange(access, membershipId);
  }

  async createForMember(access: AccessContext, userId: string, memberId: string, body: CreateMembershipBody): Promise<MemberMembershipResponse> {
    const content = await this.statute.at(body.from);
    if (!content.models.some((m) => m.key === body.modelKey)) throw ProblemException.validation([{ path: '/body/modelKey', code: 'invalid_value' }]);
    const result = await this.repo.createForMember({ memberId, modelKey: body.modelKey, from: body.from, createdBy: userId });
    if (result.status !== 'created') {
      throw result.status === 'not-found' ? ProblemException.notFound() : ProblemException.conflict('membership-overlap', 'Member already has a membership in this period');
    }
    this.audit.change({ field: 'membership', oldValue: null, newValue: result.id });
    this.audit.change({ field: 'membership.model', oldValue: null, newValue: body.modelKey });
    return this.forMember(access, memberId);
  }

  async recordProof(access: AccessContext, memberId: string, body: RecordTrainingProofBody): Promise<MemberMembershipResponse> {
    await this.storeProof(memberId, body.provedOn, body.until);
    return this.forMember(access, memberId);
  }

  private async storeProof(memberId: string, provedOn: string, until: string): Promise<void> {
    const before = await this.repo.recordProof(memberId, provedOn, until);
    if (before === 'not-found') throw ProblemException.notFound();
    this.audit.diff(before, { provedOn, until }, { prefix: 'trainingProof', memberId });
  }

  async yearEnd(access: AccessContext): Promise<YearEndResponse> {
    this.assertAny(access, 'member.write');
    const ctx = await this.yearEndContext();
    const items = await this.allCases(access, ctx);
    return { active: ctx.active, activeFrom: ctx.activeFrom, referenceDay: ctx.referenceDay, today: ctx.today, items };
  }

  async allCases(access: AccessContext, ctx: YearEndContext & { active: boolean }): Promise<YearEndCase[]> {
    const visibility = this.visibility(access);
    const ids = await this.repo.withPerson(visibility.writable, ctx.today);
    const records = await this.repo.records(ids, visibility);
    const order = ['limit-exceeded', 'proof-expiring', 'model-outgrown', 'single-remaining', 'model-removed'];
    return records
      .flatMap((r) => violationCases(r, ctx))
      .sort(
        (a, b) =>
          Number(b.current) - Number(a.current) ||
          order.indexOf(a.kind) - order.indexOf(b.kind) ||
          (a.membership.names[0] ?? '').localeCompare(b.membership.names[0] ?? '', 'de') ||
          a.id.localeCompare(b.id),
      );
  }

  async resolve(access: AccessContext, userId: string, caseId: string, action: YearEndAction): Promise<YearEndResponse> {
    this.assertAny(access, 'member.write');
    const yearEndCtx = await this.yearEndContext();
    const [, membershipId, entryId, referenceDay] = caseId.split('.');
    const ctx = referenceDay === yearEndCtx.today ? currentContext(yearEndCtx) : yearEndCtx;
    if (!ctx.current && (!ctx.active || referenceDay !== ctx.referenceDay)) throw ProblemException.notFound();
    const record = await this.writableRecord(access, membershipId);
    const found = yearEndCases(record, ctx).find((c) => c.id === caseId);
    if (!found) throw ProblemException.notFound();
    const chosen = found.actions.find((a) => a.action === action);
    if (!chosen) throw ProblemException.validation([{ path: '/body/action', code: 'invalid_value' }]);
    const person = record.persons.find((p) => p.entryId === entryId);
    if (action === 'switch-model' && chosen.modelKey) {
      await this.switchModel(record, chosen.modelKey, ctx.referenceDay, userId);
    } else if (action === 'own-membership' && chosen.modelKey && person) {
      await this.leave(record.id, person.memberId, addDays(ctx.referenceDay, -1), chosen.modelKey, userId);
    } else if ((action === 'training-exception' || action === 'proof-recorded') && person) {
      await this.storeProof(person.memberId, ctx.today, suggestedProofUntil(ctx.today, ctx.now.ageLimits.trainingProofMonths));
    } else {
      throw ProblemException.validation([{ path: '/body/action', code: 'invalid_value' }]);
    }
    return this.yearEnd(access);
  }

  private async build(record: MembershipRecord, ctx: YearEndContext & { active: boolean }): Promise<MembershipDetail> {
    const { today, now, next, referenceDay } = ctx;
    const nowRef = referenceDayFor(today, now.ageLimits.referenceDate);
    const model = modelAt(record, today);
    const modelKey = model?.modelKey ?? '';
    const overridden = !!record.overrideReason;
    const shown = current(record.persons, today);
    const persons: MembershipPerson[] = (shown.length ? shown : record.persons.slice(-1)).map((p) =>
      p.readable
        ? {
            visible: true,
            entryId: p.entryId,
            memberId: p.memberId,
            name: fullName(p),
            age: p.birthDate ? ageOn(p.birthDate, today) : null,
            role: roleAt(p, nowRef, now),
            nextRole: roleAt(p, referenceDay, next),
            nextAge: p.birthDate ? ageOn(p.birthDate, referenceDay) : null,
            status: this.statusRef(now, statusAt(record, p.memberId, today)),
            validFrom: p.validFrom,
            validTo: p.validTo,
            isPayer: record.payerMemberId === p.memberId,
            canWrite: p.writable,
            trainingProofUntil: p.proofUntil,
          }
        : { visible: false, entryId: p.entryId, validFrom: p.validFrom, validTo: p.validTo },
    );
    return {
      id: record.id,
      model: modelRef(now, modelKey),
      modelSince: model?.validFrom ?? today,
      payer: await this.payer(record, today),
      persons,
      occupancy: occupancyAt(personsAt(record, today, EXITED_STATUS_KEY), today, now, modelKey, overridden),
      nextOccupancy: occupancyAt(personsAt(record, referenceDay, EXITED_STATUS_KEY), referenceDay, next, modelAt(record, referenceDay)?.modelKey, overridden),
      limitOverride: record.overrideReason && record.overrideAt ? { reason: record.overrideReason, at: record.overrideAt.toISOString(), by: record.overrideBy } : null,
      ageLimits: { childUntil: now.ageLimits.childUntil, trainingUntil: now.ageLimits.trainingUntil, referenceDate: now.ageLimits.referenceDate },
      history: this.history(record, now),
      hints: ctx.active ? yearEndCases(record, ctx) : [],
      canWrite: shown.some((p) => p.writable) || (shown.length === 0 && record.persons.some((p) => p.writable)),
      today,
      models: modelRefs(now),
      payerOptions: await this.payerOptions(record, today),
    };
  }

  private statusRef(content: StatuteContent, key: string | null) {
    if (!key) return null;
    return { key, name: content.statuses.find((s) => s.key === key)?.name ?? key };
  }

  private history(record: MembershipRecord, content: StatuteContent): MembershipDetail['history'] {
    const name = (p: PersonEntry) => (p.readable ? fullName(p) : null);
    const items: MembershipDetail['history'] = [
      ...record.models.map((m) => ({ date: m.validFrom, kind: 'model-changed' as const, name: null, model: modelRef(content, m.modelKey).name })),
      ...record.persons.map((p) => ({ date: p.validFrom, kind: 'person-added' as const, name: name(p), model: null })),
      ...record.persons.flatMap((p) => (p.validTo ? [{ date: p.validTo, kind: 'person-removed' as const, name: name(p), model: null }] : [])),
    ];
    return items.sort((a, b) => b.date.localeCompare(a.date));
  }

  private async payer(record: MembershipRecord, today: string): Promise<Payer | null> {
    const present = current(record.persons, today);
    if (record.payerMemberId) {
      const person = present.find((p) => p.memberId === record.payerMemberId);
      if (!person) return null;
      return person.readable ? { kind: 'member', id: person.memberId, name: fullName(person) } : { kind: 'member', id: null, name: null };
    }
    if (record.payerRelationId) {
      const relation = await this.repo.relation(record.payerRelationId);
      if (!relation) return null;
      const ward = present.find((p) => p.memberId === relation.memberId);
      if (!ward) return null;
      return ward?.readable ? { kind: 'guardian', id: relation.id, name: `${relation.firstName ?? ''} ${relation.lastName ?? ''}`.trim() } : { kind: 'guardian', id: null, name: null };
    }
    return null;
  }

  private async payerOptions(record: MembershipRecord, today: string): Promise<Payer[]> {
    const readable = [...new Map(current(record.persons, today).filter((p) => p.readable).map((p) => [p.memberId, p])).values()];
    const guardians = await this.repo.guardianOptions(readable.map((p) => p.memberId));
    return [
      ...readable.map((p) => ({ kind: 'member' as const, id: p.memberId, name: fullName(p) })),
      ...guardians.map((g) => ({ kind: 'guardian' as const, id: g.id, name: `${g.firstName ?? ''} ${g.lastName ?? ''}`.trim() })),
    ];
  }

  private auditPersons(record: MembershipRecord): string[] {
    const today = this.scope.today();
    const readable = record.persons.filter((p) => p.readable);
    const active = readable.filter((p) => p.validTo === null || p.validTo >= today);
    return [...new Set((active.length ? active : readable).map((p) => p.memberId))];
  }

  private async detailAfterChange(access: AccessContext, membershipId: string): Promise<MembershipDetail> {
    const [record] = await this.repo.records([membershipId], this.visibility(access));
    if (!record) throw ProblemException.notFound();
    return this.build(record, await this.yearEndContext());
  }

  async visibleRecord(access: AccessContext, membershipId: string): Promise<MembershipRecord> {
    const [record] = await this.repo.records([membershipId], this.visibility(access));
    if (!record || !record.persons.some((p) => p.readable)) throw ProblemException.notFound();
    return record;
  }

  async writableRecord(access: AccessContext, membershipId: string): Promise<MembershipRecord> {
    const record = await this.visibleRecord(access, membershipId);
    const today = this.scope.today();
    const active = current(record.persons, today);
    const writable = active.length ? active.some((p) => p.writable) : record.persons.some((p) => p.writable);
    if (!writable) throw ProblemException.forbidden('No member.write for any person of the membership');
    return record;
  }

  private async assertPerson(access: AccessContext, memberId: string, path: string): Promise<void> {
    if (!(await this.isReadable(access, memberId))) throw ProblemException.validation([{ path, code: 'invalid_value' }]);
    if (!(await this.isWritable(access, memberId))) throw ProblemException.forbidden('No member.write for this person');
  }

  private async isReadable(access: AccessContext, memberId: string): Promise<boolean> {
    return this.repo.matches(memberId, this.visibility(access).readable);
  }

  private async isWritable(access: AccessContext, memberId: string): Promise<boolean> {
    return this.repo.matches(memberId, this.visibility(access).writable);
  }

  private assertAny(access: AccessContext, permission: 'member.read' | 'member.write'): void {
    if (!access.anyEnsemble.has(permission)) throw ProblemException.forbidden();
  }

}
