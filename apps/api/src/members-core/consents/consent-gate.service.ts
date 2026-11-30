import { Inject, Injectable } from '@nestjs/common';
import type { ConsentEffect } from '@vm-web/shared';
import { membersWithConsent } from './consent-gate';
import { ConsentRepository } from './consent.repository';

@Injectable()
export class ConsentGate {
  constructor(@Inject(ConsentRepository) private readonly repo: ConsentRepository) {}

  async allowed(memberIds: readonly string[], effect: ConsentEffect): Promise<Set<string>> {
    const typeIds = await this.repo.typeIdsWithEffect(effect);
    if (typeIds.length === 0 || memberIds.length === 0) return new Set();
    return membersWithConsent(memberIds, typeIds, await this.repo.latestDecisions(memberIds, typeIds));
  }

  async isAllowed(memberId: string, effect: ConsentEffect): Promise<boolean> {
    return (await this.allowed([memberId], effect)).has(memberId);
  }
}
