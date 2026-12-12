import { Inject, Injectable } from '@nestjs/common';
import {
  ageOn,
  CONSENT_SELF_AGE,
  EXITED_STATUS_KEY,
  JOIN_GUARDIAN_AGE,
  type AcceptApplicationBody,
  type AcceptApplicationResponse,
  type Application,
  type RequestsInboxQuery,
  type RequestsInboxResponse,
} from '@vm-web/shared';
import type { AccessContext } from '../access/access-context';
import type { AccessUser } from '../access/access.repository';
import { ProblemException } from '../common/problem-details/problem.exception';
import { JoinSettingsService } from '../member-settings/join-settings.service';
import { StatuteService } from '../member-settings/statute.service';
import { MembersService } from '../members/members.service';
import { AuditRecorder } from '../members-core/audit/audit-recorder';
import { ConsentRepository } from '../members-core/consents/consent.repository';
import { MemberScopeService } from '../members-core/member-scope.service';
import { ChangeRequestsService } from '../privacy/change-requests.service';
import { ApplicationsRepository, type ApplicationRow } from './applications.repository';
import { JoinService } from './join.service';

@Injectable()
export class ApplicationsService {
  constructor(
    @Inject(ApplicationsRepository) private readonly repo: ApplicationsRepository,
    @Inject(ChangeRequestsService) private readonly changes: ChangeRequestsService,
    @Inject(MembersService) private readonly members: MembersService,
    @Inject(ConsentRepository) private readonly consents: ConsentRepository,
    @Inject(JoinSettingsService) private readonly settings: JoinSettingsService,
    @Inject(JoinService) private readonly join: JoinService,
    @Inject(StatuteService) private readonly statute: StatuteService,
    @Inject(MemberScopeService) private readonly clock: MemberScopeService,
    @Inject(AuditRecorder) private readonly audit: AuditRecorder,
  ) {}

  async inbox(access: AccessContext, query: RequestsInboxQuery): Promise<RequestsInboxResponse> {
    const mayApplications = access.has('member.applications');
    const mayChanges = access.anyEnsemble.has('member.write');
    if (!mayApplications && !mayChanges) throw ProblemException.forbidden();
    const changes = mayChanges ? await this.changes.inbox(access, query) : { items: [], counts: { open: 0 } };
    if (!mayApplications) return changes;
    const today = this.clock.today();
    const content = await this.statute.at(today);
    const rows = query.type === 'change' ? [] : await this.repo.list(query.state);
    const applications = rows.map((row) => ({
      id: row.id,
      type: 'application' as const,
      name: `${row.firstName} ${row.lastName}`,
      memberId: row.memberId,
      fields: [],
      state: (row.state === 'accepting' ? 'confirmed' : row.state) as RequestsInboxResponse['items'][number]['state'],
      createdAt: row.createdAt.toISOString(),
      validFrom: null,
      application: { modelName: content.models.find((m) => m.key === row.data.modelKey)?.name ?? null, age: ageOn(row.data.birthDate, today) },
    }));
    const items = [...applications, ...changes.items].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return { items, counts: { open: changes.counts.open + (await this.repo.countOpen()) } };
  }

  async detail(access: AccessContext, id: string): Promise<Application> {
    const row = await this.find(id);
    const today = this.clock.today();
    const content = await this.statute.at(today);
    const settings = await this.settings.get();
    const types = await this.consents.types();
    const statuses = content.statuses.filter((s) => s.key !== EXITED_STATUS_KEY).map((s) => ({ key: s.key, name: s.name }));
    const startStatus = statuses.find((s) => s.key === settings.startStatusKey) ?? statuses[0] ?? null;
    const model = content.models.find((m) => m.key === row.data.modelKey);
    const consents = row.data.consents.flatMap((c) => {
      const type = types.find((t) => t.id === c.consentTypeId);
      return type ? [{ id: type.id, name: type.name, granted: c.granted, effects: type.effects }] : [];
    });
    const d = row.data;
    return {
      id: row.id,
      state: row.state === 'accepting' ? 'confirmed' : (row.state as Application['state']),
      createdAt: row.createdAt.toISOString(),
      confirmedAt: row.confirmedAt?.toISOString() ?? null,
      decidedAt: row.decidedAt?.toISOString() ?? null,
      decidedBy: row.decidedByName,
      reason: row.reason,
      memberId: row.memberId,
      person: {
        firstName: d.firstName,
        lastName: d.lastName,
        birthDate: d.birthDate,
        age: ageOn(d.birthDate, today),
        email: d.email,
        gender: d.gender,
        phone: d.phone,
        street: d.street,
        postalCode: d.postalCode,
        city: d.city,
        instrument: d.instrument,
      },
      model: model ? { key: model.key, name: model.name, annualFeeCents: model.annualFeeCents } : null,
      guardian: d.guardian ? { firstName: d.guardian.firstName, lastName: d.guardian.lastName, phone: d.guardian.phone, email: d.guardian.email } : null,
      consents: consents.map(({ id: typeId, name, granted }) => ({ id: typeId, name, granted })),
      statuteFrom: row.statuteValidFrom,
      startStatus,
      statuses,
      ensembles: await this.repo.ensembleNames(access.isAdmin ? 'all' : access.ensemblesWith('member.create')),
      accountPermission: consents.some((c) => c.granted && c.effects.includes('account-access')),
    };
  }

  async accept(access: AccessContext, user: AccessUser, id: string, body: AcceptApplicationBody): Promise<AcceptApplicationResponse> {
    const row = await this.find(id);
    const claimed = await this.repo.claim(id);
    if (!claimed) throw ProblemException.conflict('conflict', 'Only confirmed applications can be accepted');
    const d = row.data;
    const today = this.clock.today();
    let memberId: string;
    if (claimed.memberId) {
      memberId = claimed.memberId;
    } else {
      try {
        const created = await this.members.create(
          access,
          user.id,
          {
            firstName: d.firstName,
            lastName: d.lastName,
            birthDate: d.birthDate,
            gender: d.gender,
            email: d.email,
            phone: d.phone,
            mobile: null,
            street: d.street,
            postalCode: d.postalCode,
            city: d.city,
            entryDate: today,
            ensembleIds: body.ensembleIds,
            statusKey: body.statusKey,
            guardians: d.guardian && ageOn(d.birthDate, today) < JOIN_GUARDIAN_AGE ? [{ kind: 'person', firstName: d.guardian.firstName, lastName: d.guardian.lastName, phone: d.guardian.phone, email: d.guardian.email, street: null, postalCode: null, city: null }] : [],
            membership: d.modelKey ? { kind: 'new', modelKey: d.modelKey } : null,
            customFields: {},
          },
          { requireCreate: false, origin: 'application', enforceRequiredFields: false },
        );
        memberId = created.id;
        await this.repo.setMember(id, memberId);
      } catch (error) {
        await this.repo.release(id);
        throw error;
      }
    }
    try {
      return await this.finishAccept(user, row, memberId);
    } catch (error) {
      await this.repo.pause(id);
      throw error;
    }
  }

  private async finishAccept(user: AccessUser, row: ApplicationRow, memberId: string): Promise<AcceptApplicationResponse> {
    const d = row.data;
    const decidedOn = this.clock.dayOf(row.confirmedAt ?? row.createdAt);
    const underSixteen = ageOn(d.birthDate, decidedOn) < CONSENT_SELF_AGE;
    const guardianName = d.guardian ? `${d.guardian.firstName} ${d.guardian.lastName}` : null;
    const types = await this.consents.types();
    let canCreateAccount = false;
    const already = new Set((await this.consents.latestDecisions([memberId], d.consents.map((c) => c.consentTypeId))).map((c) => c.consentTypeId));
    for (const consent of d.consents) {
      const type = types.find((t) => t.id === consent.consentTypeId);
      if (already.has(consent.consentTypeId)) {
        if (consent.granted && type?.effects.includes('account-access')) canCreateAccount = true;
        continue;
      }
      const recorded = await this.consents.record({
        memberId,
        consentTypeId: consent.consentTypeId,
        decision: consent.granted ? 'granted' : 'revoked',
        form: 'online',
        decidedOn,
        grantedByName: underSixteen ? guardianName : null,
        recordedBy: user.id,
        textVersionId: row.consentVersions[consent.consentTypeId] ?? null,
      });
      if (recorded === 'recorded' && type) {
        this.audit.change({ field: `consent.${type.name}`, oldValue: 'open', newValue: consent.granted ? 'granted' : 'revoked', memberId });
        if (consent.granted && type.effects.includes('account-access')) canCreateAccount = true;
      }
    }
    await this.repo.accepted(row.id, memberId, { id: user.id, name: user.name });
    this.audit.change({ field: 'application', oldValue: 'confirmed', newValue: 'accepted', memberId });
    return { memberId, canCreateAccount };
  }

  async reject(user: AccessUser, id: string, reason: string): Promise<Application['state']> {
    const row = await this.repo.reject(id, reason, { id: user.id, name: user.name });
    if (!row) throw ProblemException.conflict('conflict', 'Application already decided');
    this.audit.change({ field: 'application', oldValue: row.state, newValue: 'rejected', memberId: null });
    await this.join.sendRejection(row, reason);
    return 'rejected';
  }

  async resend(id: string): Promise<void> {
    const row = await this.find(id);
    if (!(await this.join.resendConfirmation(row))) throw ProblemException.conflict('mail-not-configured', 'Mail could not be sent');
  }

  private async find(id: string): Promise<ApplicationRow> {
    const row = await this.repo.byId(id);
    if (!row) throw ProblemException.notFound();
    return row;
  }
}
