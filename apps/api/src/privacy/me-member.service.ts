import { Inject, Injectable, StreamableFile } from '@nestjs/common';
import {
  ageOn,
  CONSENT_SELF_AGE,
  latestPerType,
  mergePeriods,
  qualificationStateOn,
  type CreateChangeRequestBody,
  type ChangeRequestList,
  type DataExportQuery,
  type DecideMyConsentBody,
  type MyConsentsResponse,
  type MyMemberDataResponse,
  type Period,
} from '@vm-web/shared';
import { ProblemException } from '../common/problem-details/problem.exception';
import { StatuteService } from '../member-settings/statute.service';
import { AuditRecorder } from '../members-core/audit/audit-recorder';
import { HonorFactsRepository } from '../members-core/honor-facts.repository';
import { honorFactsOf } from '../members-core/honor-facts';
import { MemberScopeService } from '../members-core/member-scope.service';
import { AccountRepository } from './account.repository';
import { ChangeRequestsService } from './change-requests.service';
import { DataExportService } from './data-export.service';
import { MemberConsentsService, publicConsent } from './member-consents.service';

const DAYS_PER_YEAR = 365.2425;

function fullYears(periods: readonly Period[], today: string): number {
  const days = mergePeriods(periods)
    .filter((p) => p.from <= today)
    .reduce((sum, p) => sum + (Date.parse(`${p.to !== null && p.to < today ? p.to : today}T00:00:00Z`) - Date.parse(`${p.from}T00:00:00Z`)) / 86_400_000 + 1, 0);
  return Math.floor(days / DAYS_PER_YEAR);
}

function linked(memberId: string | null): string {
  if (!memberId) throw new ProblemException(404, 'no-member-linked', 'No member linked to this account');
  return memberId;
}

@Injectable()
export class MeMemberService {
  constructor(
    @Inject(AccountRepository) private readonly accounts: AccountRepository,
    @Inject(DataExportService) private readonly exports: DataExportService,
    @Inject(MemberConsentsService) private readonly consents: MemberConsentsService,
    @Inject(ChangeRequestsService) private readonly changes: ChangeRequestsService,
    @Inject(HonorFactsRepository) private readonly facts: HonorFactsRepository,
    @Inject(StatuteService) private readonly statute: StatuteService,
    @Inject(MemberScopeService) private readonly scope: MemberScopeService,
    @Inject(AuditRecorder) private readonly audit: AuditRecorder,
  ) {}

  async memberId(userId: string): Promise<string> {
    return linked(await this.accounts.memberOfUser(userId));
  }

  async setIban(userId: string, iban: string | null): Promise<void> {
    const memberId = linked(await this.accounts.setIban(userId, iban));
    this.audit.change({ field: 'iban', oldValue: null, newValue: null, memberId });
  }

  async memberData(userId: string): Promise<MyMemberDataResponse> {
    const memberId = await this.memberId(userId);
    const today = this.scope.today();
    const raw = await this.exports.raw(memberId);
    if (!raw) throw ProblemException.notFound();
    const content = await this.statute.at(today);
    const [factsRow] = await this.facts.load(undefined, [memberId]);
    const facts = honorFactsOf(factsRow, content);
    const m = raw.member;
    const currentStatus = [...raw.statuses].reverse().find((s) => s.validFrom <= today);
    const membership = raw.memberships.find((x) => x.from <= today && (x.to === null || x.to >= today) && x.modelFrom <= today && (x.modelTo === null || x.modelTo >= today));
    const model = membership ? content.models.find((x) => x.key === membership.modelKey) : undefined;
    const permission = (await this.consents.items(memberId)).find((c) => c.type.effects.includes('account-access'));
    return {
      member: {
        id: m.id,
        memberNumber: m.memberNumber,
        firstName: m.firstName,
        lastName: m.lastName,
        birthDate: m.birthDate,
        gender: m.gender as MyMemberDataResponse['member']['gender'],
        email: m.email,
        phone: m.phone,
        mobile: m.mobile,
        street: m.street,
        postalCode: m.postalCode,
        city: m.city,
        entryDate: m.entryDate,
      },
      iban: m.iban,
      status: currentStatus ? (content.statuses.find((s) => s.key === currentStatus.statusKey)?.name ?? currentStatus.statusKey) : null,
      membership: membership ? { model: model?.name ?? membership.modelKey, since: membership.modelFrom > membership.from ? membership.modelFrom : membership.from, group: !!model?.group, annualFeeCents: model?.annualFeeCents ?? null } : null,
      activeYears: fullYears(facts.activePeriods, today),
      memberYears: fullYears(facts.memberPeriods, today),
      qualifications: latestPerType(raw.qualifications).map((q) => ({ name: q.name, acquiredOn: q.acquiredOn, validUntil: q.validUntil, state: qualificationStateOn(q.validUntil, q.reminderMonths, today) })),
      honors: raw.honors.map((h) => ({ name: h.name, awardedOn: h.awardedOn })),
      offices: raw.offices.map((o) => ({ name: o.name, validFrom: o.validFrom, validTo: o.validTo })),
      accountPermission: { granted: permission?.state === 'granted', decidedOn: permission?.decidedOn ?? null },
      openChangeRequests: (await this.changes.forMember(memberId, false)).items.filter((r) => r.state === 'open' || r.state === 'scheduled'),
      today,
    };
  }

  async myConsents(userId: string): Promise<MyConsentsResponse> {
    const memberId = await this.memberId(userId);
    const today = this.scope.today();
    const raw = await this.exports.raw(memberId);
    const canDecide = !raw?.member.birthDate || ageOn(raw.member.birthDate, today) >= CONSENT_SELF_AGE;
    const items = await this.consents.items(memberId);
    return {
      items: items.map((item) => ({ ...publicConsent(item), text: item.text, selfDecidable: canDecide && !item.type.effects.includes('account-access') })),
      canDecide,
      today,
    };
  }

  async decide(userId: string, body: DecideMyConsentBody): Promise<MyConsentsResponse> {
    const current = await this.myConsents(userId);
    const item = current.items.find((i) => i.type.id === body.consentTypeId);
    if (!item) throw ProblemException.validation([{ path: '/body/consentTypeId', code: 'invalid_value' }]);
    if (!item.selfDecidable) throw ProblemException.forbidden('Consent cannot be decided by the member');
    const memberId = await this.memberId(userId);
    await this.consents.record(memberId, userId, { consentTypeId: body.consentTypeId, decision: body.decision, form: 'online', decidedOn: current.today, grantedBy: null }, { requireGuardian: false });
    return this.myConsents(userId);
  }

  async changeRequests(userId: string): Promise<ChangeRequestList> {
    return this.changes.forMember(await this.memberId(userId), false);
  }

  async createChangeRequest(userId: string, body: CreateChangeRequestBody): Promise<ChangeRequestList> {
    const memberId = await this.memberId(userId);
    await this.changes.create(memberId, userId, body);
    return this.changes.forMember(memberId, false);
  }

  async withdraw(userId: string, requestId: string): Promise<ChangeRequestList> {
    const memberId = await this.memberId(userId);
    await this.changes.withdraw(memberId, requestId);
    return this.changes.forMember(memberId, false);
  }

  async dataExport(userId: string, query: DataExportQuery): Promise<StreamableFile> {
    const memberId = await this.memberId(userId);
    this.audit.subjects([memberId]);
    return this.exports.file(memberId, query, { criminalRecord: true, iban: true });
  }
}
