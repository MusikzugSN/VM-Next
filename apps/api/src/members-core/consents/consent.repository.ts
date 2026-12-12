import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { ConsentDecision, ConsentEffect, ConsentForm } from '@vm-web/shared';
import { chunk } from '../../common/collections';
import { uuidv7 } from '../../common/ids/uuid-v7';
import { DATABASE, type Database, type Tx } from '../../db/database';
import { withNameTaken } from '../../db/db-errors';
import { consentTextVersions, consentTypes, memberConsents, users } from '../../db/schema';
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

  types() {
    return this.db.select().from(consentTypes).orderBy(asc(consentTypes.position), asc(consentTypes.name));
  }

  textVersions() {
    return this.db.select().from(consentTextVersions).orderBy(asc(consentTextVersions.validFrom));
  }

  async allLatest(typeIds: readonly string[]) {
    if (typeIds.length === 0) return [];
    const ranked = this.db
      .select({
        memberId: memberConsents.memberId,
        consentTypeId: memberConsents.consentTypeId,
        decision: memberConsents.decision,
        textVersionId: memberConsents.textVersionId,
        rank: sql<number>`row_number() over (partition by ${memberConsents.memberId}, ${memberConsents.consentTypeId} order by ${desc(memberConsents.decidedOn)}, ${desc(memberConsents.recordedAt)}, ${desc(memberConsents.id)})`.as('rank'),
      })
      .from(memberConsents)
      .where(inArray(memberConsents.consentTypeId, [...typeIds]))
      .as('ranked');
    return this.db
      .select({ memberId: ranked.memberId, consentTypeId: ranked.consentTypeId, decision: ranked.decision, textVersionId: ranked.textVersionId })
      .from(ranked)
      .where(eq(ranked.rank, 1));
  }

  memberEvents(memberId: string) {
    return this.db
      .select({ consent: memberConsents, textValidFrom: consentTextVersions.validFrom, recordedByName: users.name })
      .from(memberConsents)
      .innerJoin(consentTextVersions, eq(consentTextVersions.id, memberConsents.textVersionId))
      .leftJoin(users, eq(users.id, memberConsents.recordedBy))
      .where(eq(memberConsents.memberId, memberId))
      .orderBy(desc(memberConsents.decidedOn), desc(memberConsents.recordedAt), desc(memberConsents.id));
  }

  createType(input: { name: string; effects: ConsentEffect[]; text: string; validFrom: string }): Promise<string> {
    return withNameTaken(() =>
      this.db.transaction(async (tx) => {
        const id = uuidv7();
        const [{ next }] = await tx.select({ next: sql<number>`coalesce(max(${consentTypes.position}) + 1, 0)` }).from(consentTypes);
        await tx.insert(consentTypes).values({ id, name: input.name, effects: input.effects, position: next });
        await tx.insert(consentTextVersions).values({ id: uuidv7(), consentTypeId: id, validFrom: input.validFrom, text: input.text });
        return id;
      }),
    );
  }

  updateType(id: string, input: { name: string; effects: ConsentEffect[]; archived: boolean }) {
    return withNameTaken(() =>
      this.db.transaction(async (tx) => {
        const [before] = await tx.select().from(consentTypes).where(eq(consentTypes.id, id)).for('update');
        if (!before) return null;
        await tx
          .update(consentTypes)
          .set({ name: input.name, effects: input.effects, archivedAt: input.archived ? (before.archivedAt ?? new Date()) : null, updatedAt: new Date() })
          .where(eq(consentTypes.id, id));
        return before;
      }),
    );
  }

  addTextVersion(typeId: string, validFrom: string, text: string): Promise<'added' | 'not-found' | 'too-early'> {
    return this.db.transaction(async (tx) => {
      const [type] = await tx.select({ id: consentTypes.id }).from(consentTypes).where(eq(consentTypes.id, typeId)).for('update');
      if (!type) return 'not-found';
      const [latest] = await tx.select().from(consentTextVersions).where(eq(consentTextVersions.consentTypeId, typeId)).orderBy(desc(consentTextVersions.validFrom)).limit(1);
      if (latest && latest.validFrom >= validFrom) return 'too-early';
      await tx.insert(consentTextVersions).values({ id: uuidv7(), consentTypeId: typeId, validFrom, text });
      return 'added';
    });
  }

  record(input: {
    memberId: string;
    consentTypeId: string;
    decision: ConsentDecision;
    form: ConsentForm;
    decidedOn: string;
    grantedByName: string | null;
    recordedBy: string | null;
    textVersionId?: string | null;
  }): Promise<'recorded' | 'unknown-type'> {
    return this.db.transaction(async (tx) => {
      const { textVersionId, ...values } = input;
      const version = (textVersionId && (await textVersionOf(tx, input.consentTypeId, textVersionId))) || (await textVersionAt(tx, input.consentTypeId, input.decidedOn));
      if (!version) return 'unknown-type';
      await tx.insert(memberConsents).values({ id: uuidv7(), ...values, textVersionId: version });
      return 'recorded';
    });
  }

  async ensureEffectType(effect: ConsentEffect, name: string, text: string, today: string): Promise<string> {
    const [existing] = await this.typeIdsWithEffect(effect);
    return existing ?? this.createType({ name, effects: [effect], text, validFrom: today });
  }
}

async function textVersionOf(tx: Tx, typeId: string, versionId: string): Promise<string | null> {
  const [row] = await tx
    .select({ id: consentTextVersions.id })
    .from(consentTextVersions)
    .innerJoin(consentTypes, eq(consentTypes.id, consentTextVersions.consentTypeId))
    .where(and(eq(consentTextVersions.id, versionId), eq(consentTextVersions.consentTypeId, typeId), isNull(consentTypes.archivedAt)));
  return row?.id ?? null;
}

async function textVersionAt(tx: Tx, typeId: string, date: string): Promise<string | null> {
  const [type] = await tx.select({ id: consentTypes.id }).from(consentTypes).where(and(eq(consentTypes.id, typeId), isNull(consentTypes.archivedAt)));
  if (!type) return null;
  const versions = await tx.select().from(consentTextVersions).where(eq(consentTextVersions.consentTypeId, typeId)).orderBy(asc(consentTextVersions.validFrom));
  return ([...versions].reverse().find((v) => v.validFrom <= date) ?? versions[0])?.id ?? null;
}
