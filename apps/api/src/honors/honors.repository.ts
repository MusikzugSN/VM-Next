import { Inject, Injectable } from '@nestjs/common';
import type { HonorAwarder } from '@vm-web/shared';
import { and, asc, eq, gte, inArray, lte, type SQL } from 'drizzle-orm';
import { uuidv7 } from '../common/ids/uuid-v7';
import { DATABASE, type Database } from '../db/database';
import { isUniqueViolation } from '../db/db-errors';
import { honorProposals, memberHonors, members } from '../db/schema';

export type DecisionRow = typeof honorProposals.$inferSelect;

export interface NewHonor {
  memberId: string;
  ruleKey: string | null;
  name: string;
  awardedBy: HonorAwarder;
  awardedOn: string;
  occasion: string | null;
  createdBy: string;
}

@Injectable()
export class HonorsRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async matchingIds(condition: SQL, memberIds?: readonly string[]): Promise<Set<string>> {
    if (memberIds && memberIds.length === 0) return new Set();
    const rows = await this.db
      .select({ id: members.id })
      .from(members)
      .where(and(condition, memberIds ? inArray(members.id, [...memberIds]) : undefined));
    return new Set(rows.map((r) => r.id));
  }

  decisions(year: number, memberIds?: readonly string[]): Promise<DecisionRow[]> {
    return this.db
      .select()
      .from(honorProposals)
      .where(and(eq(honorProposals.year, year), memberIds ? inArray(honorProposals.memberId, [...memberIds]) : undefined));
  }

  memberDecisions(memberId: string): Promise<DecisionRow[]> {
    return this.db.select().from(honorProposals).where(eq(honorProposals.memberId, memberId)).orderBy(asc(honorProposals.year));
  }

  decide(input: { memberId: string; ruleKey: string; year: number; decision: string; reason: string | null; userId: string; userName: string }): Promise<DecisionRow | null> {
    return this.db.transaction(async (tx) => {
      const [before] = await tx
        .select()
        .from(honorProposals)
        .where(and(eq(honorProposals.memberId, input.memberId), eq(honorProposals.ruleKey, input.ruleKey), eq(honorProposals.year, input.year)))
        .for('update');
      const values = { decision: input.decision, reason: input.reason, decidedBy: input.userId, decidedByName: input.userName, decidedAt: new Date() };
      if (before) await tx.update(honorProposals).set(values).where(eq(honorProposals.id, before.id));
      else await tx.insert(honorProposals).values({ id: uuidv7(), memberId: input.memberId, ruleKey: input.ruleKey, year: input.year, ...values });
      return before ?? null;
    });
  }

  async award(rows: readonly NewHonor[]): Promise<'awarded' | 'already-awarded'> {
    try {
      await this.db.transaction(async (tx) => {
        await tx.insert(memberHonors).values(rows.map((r) => ({ id: uuidv7(), ...r })));
      });
      return 'awarded';
    } catch (error) {
      if (isUniqueViolation(error)) return 'already-awarded';
      throw error;
    }
  }

  awarded(condition: SQL, from: string, to: string) {
    return this.db
      .select({ honor: memberHonors, firstName: members.firstName, lastName: members.lastName })
      .from(memberHonors)
      .innerJoin(members, eq(members.id, memberHonors.memberId))
      .where(and(condition, gte(memberHonors.awardedOn, from), lte(memberHonors.awardedOn, to)))
      .orderBy(asc(memberHonors.awardedOn), asc(members.lastName));
  }

  memberHonors(memberId: string) {
    return this.db.select().from(memberHonors).where(eq(memberHonors.memberId, memberId)).orderBy(asc(memberHonors.awardedOn));
  }

  remove(memberId: string, honorId: string): Promise<typeof memberHonors.$inferSelect | null> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .select()
        .from(memberHonors)
        .where(and(eq(memberHonors.id, honorId), eq(memberHonors.memberId, memberId)))
        .for('update');
      if (!row) return null;
      await tx.delete(memberHonors).where(eq(memberHonors.id, honorId));
      return row;
    });
  }
}
