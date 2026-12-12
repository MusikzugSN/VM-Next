import { Inject, Injectable } from '@nestjs/common';
import type { ConsentTypesResponse, NewConsentTextBody, SaveConsentTypeBody } from '@vm-web/shared';
import { ProblemException } from '../common/problem-details/problem.exception';
import { AuditRecorder } from '../members-core/audit/audit-recorder';
import { ConsentRepository } from '../members-core/consents/consent.repository';
import { MemberScopeService } from '../members-core/member-scope.service';
import { ActiveMembersRepository } from './active-members.repository';

export const CONSENT_TYPES_AUDIT_BLOCK = 'consent-types';

@Injectable()
export class ConsentTypesService {
  constructor(
    @Inject(ConsentRepository) private readonly repo: ConsentRepository,
    @Inject(ActiveMembersRepository) private readonly members: ActiveMembersRepository,
    @Inject(MemberScopeService) private readonly clock: MemberScopeService,
    @Inject(AuditRecorder) private readonly audit: AuditRecorder,
  ) {}

  async list(): Promise<ConsentTypesResponse> {
    const today = this.clock.today();
    const [types, versions] = await Promise.all([this.repo.types(), this.repo.textVersions()]);
    const latest = await this.repo.allLatest(types.map((t) => t.id));
    const active = await this.members.notExitedIds(today);
    return {
      today,
      items: types.map((type) => {
        const own = versions.filter((v) => v.consentTypeId === type.id);
        const current = [...own].reverse().find((v) => v.validFrom <= today) ?? null;
        const planned = own.find((v) => v.validFrom > today) ?? null;
        const decisions = latest.filter((l) => l.consentTypeId === type.id && active.has(l.memberId));
        const granted = decisions.filter((d) => d.decision === 'granted');
        return {
          id: type.id,
          name: type.name,
          effects: type.effects,
          archived: type.archivedAt !== null,
          current: current && { id: current.id, validFrom: current.validFrom, text: current.text },
          planned: planned && { id: planned.id, validFrom: planned.validFrom, text: planned.text },
          counts: {
            granted: granted.length,
            revoked: decisions.length - granted.length,
            open: Math.max(0, active.size - decisions.length),
            olderText: current ? granted.filter((g) => g.textVersionId !== current.id).length : 0,
          },
        };
      }),
    };
  }

  async save(body: SaveConsentTypeBody): Promise<ConsentTypesResponse> {
    if (body.id === null) {
      if (!body.text) throw ProblemException.validation([{ path: '/body/text', code: 'too_small' }]);
      await this.repo.createType({ name: body.name, effects: body.effects, text: body.text, validFrom: this.clock.today() });
      this.audit.diff(null, { name: body.name, effects: body.effects }, { prefix: body.name });
    } else {
      const before = await this.repo.updateType(body.id, { name: body.name, effects: body.effects, archived: body.archived });
      if (!before) throw ProblemException.notFound();
      this.audit.diff({ name: before.name, effects: before.effects, archived: before.archivedAt !== null }, { name: body.name, effects: body.effects, archived: body.archived }, { prefix: before.name });
    }
    return this.list();
  }

  async newText(typeId: string, body: NewConsentTextBody): Promise<ConsentTypesResponse> {
    if (body.validFrom < this.clock.today()) throw ProblemException.validation([{ path: '/body/validFrom', code: 'too_small' }]);
    const result = await this.repo.addTextVersion(typeId, body.validFrom, body.text);
    if (result === 'not-found') throw ProblemException.notFound();
    if (result === 'too-early') throw ProblemException.conflict('version-date-taken', 'A newer text version exists');
    this.audit.change({ field: `${typeId}.text`, oldValue: null, newValue: body.validFrom });
    return this.list();
  }
}
