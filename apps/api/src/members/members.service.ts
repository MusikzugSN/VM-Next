import { Inject, Injectable } from '@nestjs/common';
import {
  addDays,
  EXITED_STATUS_KEY,
  birthDateProblem,
  isMinorOn,
  memberMasterFieldsSchema,
  qualificationHints,
  type CreatedResponse,
  type CreateMemberBody,
  type DuplicateCheckQuery,
  type DuplicateCheckResponse,
  type MemberCreateFormResponse,
  type MemberFilterOptionsResponse,
  type MemberHeaderResponse,
  type MemberListIdsQuery,
  type MemberListIdsResponse,
  type MemberListQuery,
  type MemberListResponse,
  MEMBER_LIST_IDS_LIMIT,
  type LimitBreach,
  type ValidationError,
} from '@vm-web/shared';
import type { AccessContext } from '../access/access-context';
import { mayOnMember } from '../access/member-visibility';
import { appendTo } from '../common/collections';
import { decodeCursor, toPage } from '../common/pagination/cursor';
import { checkCustomValues, displayValuesByName } from '../common/custom-fields';
import { ProblemException } from '../common/problem-details/problem.exception';
import { MemberFieldsRepository } from '../member-settings/member-fields.repository';
import { toMemberField } from '../member-settings/member-fields.service';
import { members } from '../db/schema';
import { MemberNumberService } from '../member-settings/member-number.service';
import { StatuteService } from '../member-settings/statute.service';
import { AuditRecorder } from '../members-core/audit/audit-recorder';
import { MemberScopeService } from '../members-core/member-scope.service';
import { ageOrNull, exitReasonRef, fullName, selectableStatuses, statusRef } from './member-display';
import { modelRefs } from '../memberships/membership-evaluation';
import { MembershipsService } from '../memberships/memberships.service';
import { isJoinFailure, MembersRepository, type NewMembership } from './members.repository';

@Injectable()
export class MembersService {
  constructor(
    @Inject(MembersRepository) private readonly repo: MembersRepository,
    @Inject(MemberScopeService) private readonly scope: MemberScopeService,
    @Inject(StatuteService) private readonly statute: StatuteService,
    @Inject(MemberNumberService) private readonly numbers: MemberNumberService,
    @Inject(AuditRecorder) private readonly audit: AuditRecorder,
    @Inject(MembershipsService) private readonly memberships: MembershipsService,
    @Inject(MemberFieldsRepository) private readonly customFields: MemberFieldsRepository,
  ) {}

  async list(access: AccessContext, query: MemberListQuery): Promise<MemberListResponse> {
    this.assertAny(access, 'member.read');
    const today = this.scope.today();
    const content = await this.statute.at(today);
    const rows = await this.repo.list({
      visible: this.scope.condition(access, 'member.read', members.id),
      today,
      q: query.q || undefined,
      ensembleId: query.ensembleId,
      status: query.status,
      modelKey: query.modelId,
      hint: query.hint,
      showExited: query.showExited ?? false,
      exitedKey: EXITED_STATUS_KEY,
      sort: query.sort,
      cursor: decodeCursor(query.cursor, query.sort === 'name' ? 3 : 2),
      limit: query.limit,
    });
    const page = rows.slice(0, query.limit).map((r) => r.id);
    const qualificationsByMember = new Map<string, Array<{ typeId: string; validUntil: string | null; reminderMonths: number | null }>>();
    for (const q of await this.repo.qualificationValidity(page)) appendTo(qualificationsByMember, q.memberId, q);
    const ensemblesByMember = new Map<string, string[]>();
    for (const a of await this.repo.activeEnsembles(
      rows.slice(0, query.limit).map((r) => r.id),
      today,
    ))
      appendTo(ensemblesByMember, a.memberId, a.ensembleId);
    return toPage(
      rows,
      query.limit,
      (r) => (query.sort === 'name' ? [r.sortLast, r.sortFirst, r.id] : [r.memberNumber, r.id]),
      (r) => ({
        id: r.id,
        memberNumber: r.memberNumber,
        name: fullName(r),
        email: r.email,
        age: ageOrNull(r.birthDate, today),
        entryDate: r.entryDate,
        status: r.statusKey ? statusRef(content, r.statusKey) : null,
        model: r.modelKey ? { key: r.modelKey, name: content.models.find((m) => m.key === r.modelKey)?.name ?? r.modelKey } : null,
        ensembles: this.ensembleRefs(access, ensemblesByMember.get(r.id) ?? []),
        hints: [...(Number(r.missingRequired) === 1 && r.statusKey !== EXITED_STATUS_KEY ? (['missing-required'] as const) : []), ...qualificationHints(qualificationsByMember.get(r.id) ?? [], today)],
      }),
    );
  }

  async listIds(access: AccessContext, query: MemberListIdsQuery): Promise<MemberListIdsResponse> {
    this.assertAny(access, 'member.read');
    return this.repo.listIds(
      {
        visible: this.scope.condition(access, 'member.read', members.id),
        today: this.scope.today(),
        q: query.q || undefined,
        ensembleId: query.ensembleId,
        status: query.status,
        modelKey: query.modelId,
        hint: query.hint,
        showExited: query.showExited ?? false,
        exitedKey: EXITED_STATUS_KEY,
        sort: query.sort,
      },
      MEMBER_LIST_IDS_LIMIT,
    );
  }

  async filterOptions(access: AccessContext): Promise<MemberFilterOptionsResponse> {
    this.assertAny(access, 'member.read');
    const content = await this.statute.at(this.scope.today());
    return {
      ensembles: await this.repo.ensembleOptions(access.ensemblesWith('member.read')),
      statuses: content.statuses.map((s) => ({ key: s.key, name: s.name })),
      models: content.models.map((m) => ({ key: m.key, name: m.name })),
    };
  }

  async createForm(access: AccessContext): Promise<MemberCreateFormResponse> {
    this.assertAny(access, 'member.create');
    const today = this.scope.today();
    const content = await this.statute.at(today);
    const statuses = selectableStatuses(content, EXITED_STATUS_KEY);
    const models = modelRefs(content);
    return {
      ensembles: await this.repo.ensembleOptions(access.ensemblesWith('member.create')),
      statuses,
      defaultStatusKey: statuses.find((s) => s.key === 'active')?.key ?? statuses[0]?.key ?? '',
      nextMemberNumber: await this.numbers.next(),
      today,
      models,
      defaultModelKey: models.find((m) => m.key === 'active')?.key ?? models.find((m) => !m.isGroup)?.key ?? null,
      customFields: (await this.customFields.definitions()).map(toMemberField),
    };
  }

  async duplicateCheck(access: AccessContext, query: DuplicateCheckQuery): Promise<DuplicateCheckResponse> {
    this.assertAny(access, 'member.create');
    const rows = await this.repo.duplicates(this.scope.condition(access, 'member.read', members.id), query.firstName, query.lastName, query.birthDate);
    return {
      items: rows.map((r) => ({
        id: r.id,
        name: fullName(r),
        memberNumber: r.memberNumber,
        birthDate: r.birthDate,
      })),
    };
  }

  async create(access: AccessContext, userId: string, body: CreateMemberBody, options: { requireCreate?: boolean; origin?: string; memberNumber?: string | null; statusFrom?: string; enforceRequiredFields?: boolean; ownMembership?: boolean; ownGuardianIds?: readonly string[] } = {}): Promise<CreatedResponse> {
    if (options.requireCreate !== false) this.assertAny(access, 'member.create');
    const today = this.scope.today();
    const statusFrom = options.statusFrom ?? body.entryDate ?? today;
    const own = new Set((await this.repo.ensembleOptions(access.ensemblesWith('member.create'))).map((e) => e.id));
    if (body.ensembleIds.some((id) => !own.has(id))) throw ProblemException.forbidden('Ensembles outside of own member.create ensembles');

    const errors: ValidationError[] = [];
    const content = await this.statute.at(statusFrom);
    if (!selectableStatuses(content, EXITED_STATUS_KEY).some((s) => s.key === body.statusKey)) errors.push({ path: '/body/statusKey', code: 'invalid_value' });
    const birthProblem = birthDateProblem(body.birthDate, body.entryDate, today);
    if (birthProblem) errors.push({ path: '/body/birthDate', code: birthProblem });
    else if (options.enforceRequiredFields !== false && isMinorOn(body.birthDate, today) && body.guardians.length === 0) errors.push({ path: '/body/guardians', code: 'too_small' });
    const guardianIds = body.guardians.flatMap((g) => (g.kind === 'member' ? [g.memberId] : []));
    const visible = await this.repo.visibleIds(this.scope.condition(access, 'member.read', members.id), guardianIds);
    for (const id of options.ownGuardianIds ?? []) visible.add(id);
    body.guardians.forEach((g, i) => {
      if (g.kind === 'member' && !visible.has(g.memberId))
        errors.push({
          path: `/body/guardians/${i}/memberId`,
          code: 'invalid_value',
        });
    });
    if (new Set(guardianIds).size !== guardianIds.length) errors.push({ path: '/body/guardians', code: 'custom' });
    const definitions = await this.customFields.definitions();
    const custom = checkCustomValues(definitions, body.customFields, { enforceRequired: options.enforceRequiredFields !== false });
    errors.push(...custom.errors);
    const choice = body.membership;
    if (choice?.kind === 'new' && !content.models.some((m) => m.key === choice.modelKey)) errors.push({ path: '/body/membership/modelKey', code: 'invalid_value' });
    if (choice?.kind === 'join') {
      const visible = await this.memberships.visibleRecord(access, choice.membershipId).then(
        () => true,
        () => false,
      );
      if (!visible) errors.push({ path: '/body/membership/membershipId', code: 'invalid_value' });
      else if (!options.ownMembership) await this.memberships.writableRecord(access, choice.membershipId);
    }
    if (errors.length) throw ProblemException.validation(errors);

    const { ensembleIds, statusKey, guardians } = body;
    const fields = memberMasterFieldsSchema.parse(body);
    let breaches: LimitBreach[] = [];
    const membership: NewMembership =
      choice?.kind === 'join' ? { kind: 'join', membershipId: choice.membershipId, check: this.memberships.limitCheck(statusFrom, content, false, (b) => (breaches = b)) } : choice;
    const created = await this.repo
      .create({
      fields,
      ensembleIds: [...new Set(ensembleIds)],
      statusKey,
      statusFrom,
      guardians: guardians.map((g) =>
        g.kind === 'member'
          ? { memberId: g.memberId }
          : {
              firstName: g.firstName,
              lastName: g.lastName,
              phone: g.phone,
              email: g.email,
              street: g.street,
              postalCode: g.postalCode,
              city: g.city,
            },
      ),
      membership,
      createdBy: userId,
      origin: options.origin ?? 'manual',
      memberNumber: options.memberNumber ?? null,
      customFields: { fieldIds: definitions.map((d) => d.id), values: custom.values },
    })
      .catch((error: unknown) => {
        if (!isJoinFailure(error)) throw error;
        this.memberships.throwJoinProblem(error.joinStatus, breaches);
        throw error;
      });
    this.audit.diff(
      null,
      {
        ...fields,
        memberNumber: created.memberNumber,
        status: statusKey,
        ensembles: ensembleIds.map((id) => access.ensembleName(id) ?? id),
        guardians: guardians.length || null,
        membership: choice ? (choice.kind === 'new' ? choice.modelKey : choice.membershipId) : null,
      },
      { memberId: created.id },
    );
    this.audit.diff(null, displayValuesByName(definitions, custom.values), { prefix: 'custom', memberId: created.id });
    return { id: created.id };
  }

  async header(access: AccessContext, memberId: string): Promise<MemberHeaderResponse> {
    const today = this.scope.today();
    const row = await this.repo.header(memberId, today);
    if (!row) throw ProblemException.notFound();
    const content = await this.statute.at(today);
    const statusRows = await this.repo.statusRows(memberId);
    const current = statusRows.find((r) => r.validFrom <= today);
    const latest = statusRows[0];
    const ensembleIds = [...new Set((await this.repo.activeEnsembles([memberId], today)).map((a) => a.ensembleId))];
    const exited = latest?.statusKey === EXITED_STATUS_KEY ? latest : undefined;
    return {
      id: row.id,
      memberNumber: row.memberNumber,
      name: fullName(row),
      age: ageOrNull(row.birthDate, today),
      entryDate: row.entryDate,
      status: current ? statusRef(content, current.statusKey) : null,
      exit: exited
        ? {
            date: addDays(exited.validFrom, -1),
            reason: exited.exitReasonKey ? exitReasonRef(content, exited.exitReasonKey) : null,
            planned: exited.validFrom > today,
          }
        : null,
      ensembles: this.ensembleRefs(access, ensembleIds),
      account: row.accountStatus ?? 'none',
      missingRequired: !exited && Number(row.missingRequired) === 1,
      canWrite: mayOnMember(access, 'member.write', ensembleIds),
      canDelete: mayOnMember(access, 'member.delete', ensembleIds),
    };
  }

  async delete(memberId: string, confirmName: string): Promise<void> {
    const result = await this.repo.delete(memberId, (member) => {
      if (normalized(confirmName) !== normalized(fullName(member))) {
        throw ProblemException.validation([{ path: '/body/confirmName', code: 'invalid_value' }], 'Name does not match');
      }
    });
    if (result === 'not-found') throw ProblemException.notFound();
    this.audit.change({
      field: 'member',
      oldValue: fullName(result),
      newValue: null,
    });
  }

  private ensembleRefs(access: AccessContext, ids: readonly string[]) {
    return ids.map((id) => ({ id, name: access.ensembleName(id) ?? '' })).sort((a, b) => a.name.localeCompare(b.name, 'de'));
  }

  private assertAny(access: AccessContext, permission: 'member.read' | 'member.create'): void {
    if (!access.anyEnsemble.has(permission)) throw ProblemException.forbidden();
  }
}

function normalized(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLocaleLowerCase('de');
}
