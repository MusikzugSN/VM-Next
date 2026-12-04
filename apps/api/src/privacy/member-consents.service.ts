import { Inject, Injectable } from '@nestjs/common';
import {
  ageOn,
  CONSENT_SELF_AGE,
  type ConsentForm,
  type MemberConsent,
  type MemberConsentsResponse,
  type RecordConsentBody,
} from '@vm-web/shared';
import { ProblemException } from '../common/problem-details/problem.exception';
import { AuditRecorder } from '../members-core/audit/audit-recorder';
import { ConsentRepository } from '../members-core/consents/consent.repository';
import { MemberScopeService } from '../members-core/member-scope.service';
import { AccountRepository } from './account.repository';
import { PrivacyRepository } from './privacy.repository';

export function publicConsent(item: MemberConsent): MemberConsent {
  return {
    type: item.type,
    state: item.state,
    decidedOn: item.decidedOn,
    form: item.form,
    grantedBy: item.grantedBy,
    recordedBy: item.recordedBy,
    textValidFrom: item.textValidFrom,
    newerText: item.newerText,
    history: item.history,
  };
}

@Injectable()
export class MemberConsentsService {
  constructor(
    @Inject(ConsentRepository) private readonly repo: ConsentRepository,
    @Inject(PrivacyRepository) private readonly privacy: PrivacyRepository,
    @Inject(AccountRepository) private readonly accounts: AccountRepository,
    @Inject(MemberScopeService) private readonly clock: MemberScopeService,
    @Inject(AuditRecorder) private readonly audit: AuditRecorder,
  ) {}

  async items(memberId: string, options: { includeArchived?: boolean } = {}): Promise<Array<MemberConsent & { text: string | null; currentVersionId: string | null }>> {
    const today = this.clock.today();
    const [types, versions, events] = await Promise.all([this.repo.types(), this.repo.textVersions(), this.repo.memberEvents(memberId)]);
    return types
      .filter((t) => options.includeArchived || t.archivedAt === null || events.some((e) => e.consent.consentTypeId === t.id))
      .map((type) => {
        const own = events.filter((e) => e.consent.consentTypeId === type.id);
        const latest = own[0];
        const typeVersions = versions.filter((v) => v.consentTypeId === type.id);
        const current = [...typeVersions].reverse().find((v) => v.validFrom <= today) ?? typeVersions[0] ?? null;
        return {
          type: { id: type.id, name: type.name, effects: type.effects },
          state: latest ? (latest.consent.decision === 'granted' ? 'granted' : 'revoked') : 'open',
          decidedOn: latest?.consent.decidedOn ?? null,
          form: (latest?.consent.form as ConsentForm | undefined) ?? null,
          grantedBy: latest?.consent.grantedByName ?? null,
          recordedBy: latest?.recordedByName ?? null,
          textValidFrom: latest?.textValidFrom ?? null,
          newerText: !!latest && latest.consent.decision === 'granted' && !!current && latest.textValidFrom < current.validFrom,
          history: own.map((e) => ({
            decision: e.consent.decision as 'granted' | 'revoked',
            decidedOn: e.consent.decidedOn,
            form: e.consent.form as ConsentForm,
            grantedBy: e.consent.grantedByName,
            recordedBy: e.recordedByName,
          })),
          text: current?.text ?? null,
          currentVersionId: current?.id ?? null,
        };
      });
  }

  async forMember(memberId: string): Promise<MemberConsentsResponse> {
    const today = this.clock.today();
    const member = await this.privacy.member(memberId);
    if (!member) throw ProblemException.notFound();
    const items = await this.items(memberId);
    return {
      items: items.map(publicConsent),
      needsGuardian: member.birthDate !== null && ageOn(member.birthDate, today) < CONSENT_SELF_AGE,
      guardians: await this.privacy.guardianNames(memberId),
      today,
    };
  }

  async record(memberId: string, userId: string | null, body: RecordConsentBody, options: { requireGuardian: boolean } = { requireGuardian: true }): Promise<void> {
    const member = await this.privacy.member(memberId);
    if (!member) throw ProblemException.notFound();
    if (options.requireGuardian && member.birthDate && ageOn(member.birthDate, body.decidedOn) < CONSENT_SELF_AGE && !body.grantedBy) {
      throw ProblemException.validation([{ path: '/body/grantedBy', code: 'too_small' }], 'Guardian required below 16');
    }
    const before = (await this.items(memberId)).find((i) => i.type.id === body.consentTypeId);
    if (!before) throw ProblemException.validation([{ path: '/body/consentTypeId', code: 'invalid_value' }]);
    if (body.decidedOn > this.clock.today()) throw ProblemException.validation([{ path: '/body/decidedOn', code: 'too_big' }], 'Decision date in the future');
    if (before.decidedOn && body.decidedOn < before.decidedOn) throw ProblemException.validation([{ path: '/body/decidedOn', code: 'too_small' }], 'Decision date before the latest decision');
    const result = await this.repo.record({ memberId, consentTypeId: body.consentTypeId, decision: body.decision, form: body.form, decidedOn: body.decidedOn, grantedByName: body.grantedBy, recordedBy: userId });
    if (result === 'unknown-type') throw ProblemException.validation([{ path: '/body/consentTypeId', code: 'invalid_value' }]);
    this.audit.change({ field: `consent.${before.type.name}`, oldValue: before.state, newValue: body.decision, memberId });
    if (body.decision === 'revoked' && before.type.effects.includes('account-access')) {
      const locked = await this.accounts.lock(memberId);
      if (locked === 'locked') this.audit.change({ field: 'account.status', oldValue: 'active', newValue: 'blocked', memberId });
      const cancelled = await this.accounts.cancelInvite(memberId);
      if (cancelled !== null) this.audit.change({ field: 'account.pending', oldValue: cancelled || null, newValue: null, memberId });
    }
  }
}
