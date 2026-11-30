import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { ConsentDecision, ConsentEffect } from '@vm-web/shared';
import { chunk } from '../../common/collections';
import { DATABASE, type Database } from '../../db/database';
import { consentTypes, memberConsents } from '../../db/schema';
import type { LatestConsent } from './consent-gate';

@Injectable()
export class ConsentRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async typeIdsWithEffect(effect: ConsentEffect): Promise<string[]> {
    const rows = await this.db
      .select({ id: consentTypes.id })
      .from(consentTypes)
      .where(and(isNull(consentTypes.archivedAt), sql`json_contains(${consentTypes.effects}, ${JSON.stringify(effect)})`));
    return rows.map((r) => r.id);
  }

  async latestDecisions(memberIds: readonly string[], typeIds: readonly string[]): Promise<LatestConsent[]> {
    if (memberIds.length === 0 || typeIds.length === 0) return [];
    const result: LatestConsent[] = [];
    for (const ids of chunk([...memberIds], 500)) {
      const ranked = this.db
        .select({
          memberId: memberConsents.memberId,
          consentTypeId: memberConsents.consentTypeId,
          decision: memberConsents.decision,
          rank: sql<number>`row_number() over (partition by ${memberConsents.memberId}, ${memberConsents.consentTypeId} order by ${desc(memberConsents.decidedOn)}, ${desc(memberConsents.recordedAt)}, ${desc(memberConsents.id)})`.as('rank'),
        })
        .from(memberConsents)
        .where(and(inArray(memberConsents.memberId, ids), inArray(memberConsents.consentTypeId, [...typeIds])))
        .as('ranked');
      const rows = await this.db
        .select({ memberId: ranked.memberId, consentTypeId: ranked.consentTypeId, decision: ranked.decision })
        .from(ranked)
        .where(eq(ranked.rank, 1));
      result.push(...rows.map((r) => ({ ...r, decision: r.decision as ConsentDecision })));
    }
    return result;
  }
}
