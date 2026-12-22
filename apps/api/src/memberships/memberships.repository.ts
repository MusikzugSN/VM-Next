import { Inject, Injectable } from '@nestjs/common';
import { addDays } from '@vm-web/shared';
import { and, asc, eq, gte, inArray, isNull, like, or, sql, type SQL } from 'drizzle-orm';
import { uuidv7 } from '../common/ids/uuid-v7';
import { likePattern } from '../common/sql';
import { DATABASE, type Database, type Tx } from '../db/database';
import { clubMembershipMembers, clubMembershipModels, clubMemberships, memberRelations, members, memberStatusHistory, users } from '../db/schema';

type Db = Database | Tx;

export interface PersonEntry {
  entryId: string;
  membershipId: string;
  memberId: string;
  validFrom: string;
  validTo: string | null;
  firstName: string;
  lastName: string;
  birthDate: string | null;
  proofOn: string | null;
  proofUntil: string | null;
  readable: boolean;
  writable: boolean;
}

export interface ModelPeriod {
  modelKey: string;
  validFrom: string;
  validTo: string | null;
}

export interface MembershipRecord {
  id: string;
  payerMemberId: string | null;
  payerRelationId: string | null;
  overrideReason: string | null;
  overrideAt: Date | null;
  overrideBy: string | null;
  models: ModelPeriod[];
  persons: PersonEntry[];
  statuses: Map<string, StatusPeriod[]>;
}

export interface StatusPeriod {
  statusKey: string;
  validFrom: string;
}

export interface Visibility {
  readable: SQL;
  writable: SQL;
}

const NONE: Visibility = { readable: sql`false`, writable: sql`false` };

export type CountCheck = (record: MembershipRecord) => 'ok' | 'limit-exceeded';

export type AddPersonResult = { status: 'added'; previousMembershipId: string | null } | { status: 'not-found' | 'limit-exceeded' | 'overlap' };

export function activeFrom(date: string): SQL | undefined {
  return or(isNull(clubMembershipMembers.validTo), gte(clubMembershipMembers.validTo, date));
}

export async function lockMembership(tx: Tx, membershipId: string): Promise<boolean> {
  const [row] = await tx.select({ id: clubMemberships.id }).from(clubMemberships).where(eq(clubMemberships.id, membershipId)).for('update');
  return !!row;
}

async function lockMember(tx: Tx, memberId: string): Promise<boolean> {
  const [row] = await tx.select({ id: members.id }).from(members).where(eq(members.id, memberId)).for('update');
  return !!row;
}

export async function loadRecords(db: Db, ids: readonly string[], visibility: Visibility = NONE): Promise<MembershipRecord[]> {
  if (ids.length === 0) return [];
  const list = [...ids];
  const overrideUser = users;
  const heads = await db
    .select({
      id: clubMemberships.id,
      payerMemberId: clubMemberships.payerMemberId,
      payerRelationId: clubMemberships.payerRelationId,
      overrideReason: clubMemberships.limitOverrideReason,
      overrideAt: clubMemberships.limitOverrideAt,
      overrideBy: overrideUser.name,
    })
    .from(clubMemberships)
    .leftJoin(overrideUser, eq(overrideUser.id, clubMemberships.limitOverrideBy))
    .where(inArray(clubMemberships.id, list));
  const models = await db
    .select({ membershipId: clubMembershipModels.membershipId, modelKey: clubMembershipModels.modelKey, validFrom: clubMembershipModels.validFrom, validTo: clubMembershipModels.validTo })
    .from(clubMembershipModels)
    .where(inArray(clubMembershipModels.membershipId, list))
    .orderBy(asc(clubMembershipModels.validFrom));
  const persons = await db
    .select({
      entryId: clubMembershipMembers.id,
      membershipId: clubMembershipMembers.membershipId,
      memberId: clubMembershipMembers.memberId,
      validFrom: clubMembershipMembers.validFrom,
      validTo: clubMembershipMembers.validTo,
      firstName: members.firstName,
      lastName: members.lastName,
      birthDate: members.birthDate,
      proofOn: members.trainingProofOn,
      proofUntil: members.trainingProofUntil,
      readable: sql<number>`(${visibility.readable})`,
      writable: sql<number>`(${visibility.writable})`,
    })
    .from(clubMembershipMembers)
    .innerJoin(members, eq(members.id, clubMembershipMembers.memberId))
    .where(inArray(clubMembershipMembers.membershipId, list))
    .orderBy(asc(clubMembershipMembers.validFrom), asc(members.lastName), asc(members.firstName));
  const statuses = await statusPeriods(db, [...new Set(persons.map((p) => p.memberId))]);
  return heads.map((head) => ({
    ...head,
    models: models.filter((m) => m.membershipId === head.id),
    persons: persons.filter((p) => p.membershipId === head.id).map((p) => ({ ...p, readable: Boolean(Number(p.readable)), writable: Boolean(Number(p.writable)) })),
    statuses,
  }));
}

async function statusPeriods(db: Db, memberIds: readonly string[]): Promise<Map<string, StatusPeriod[]>> {
  const result = new Map<string, StatusPeriod[]>();
  if (memberIds.length === 0) return result;
  const rows = await db
    .select({ memberId: memberStatusHistory.memberId, statusKey: memberStatusHistory.statusKey, validFrom: memberStatusHistory.validFrom })
    .from(memberStatusHistory)
    .where(inArray(memberStatusHistory.memberId, [...memberIds]))
    .orderBy(asc(memberStatusHistory.validFrom));
  for (const row of rows) result.set(row.memberId, [...(result.get(row.memberId) ?? []), { statusKey: row.statusKey, validFrom: row.validFrom }]);
  return result;
}

export interface JoinInput {
  membershipId: string;
  memberId: string;
  from: string;
  check: CountCheck;
}

export async function joinInTx(tx: Tx, input: JoinInput): Promise<AddPersonResult> {
  if (!(await lockMembership(tx, input.membershipId))) return { status: 'not-found' };
  if (!(await lockMember(tx, input.memberId))) return { status: 'not-found' };
  const own = await tx
    .select()
    .from(clubMembershipMembers)
    .where(and(eq(clubMembershipMembers.memberId, input.memberId), activeFrom(input.from)));
  if (own.some((e) => e.validFrom >= input.from && e.membershipId !== input.membershipId)) return { status: 'overlap' };
  if (own.some((e) => e.membershipId === input.membershipId)) return { status: 'overlap' };
  const [record] = await loadRecords(tx, [input.membershipId]);
  const candidate: PersonEntry = {
    entryId: '',
    membershipId: input.membershipId,
    memberId: input.memberId,
    validFrom: input.from,
    validTo: null,
    firstName: '',
    lastName: '',
    birthDate: null,
    proofOn: null,
    proofUntil: null,
    readable: true,
    writable: true,
  };
  const [person] = await tx.select({ firstName: members.firstName, lastName: members.lastName, birthDate: members.birthDate, entryDate: members.entryDate, proofOn: members.trainingProofOn, proofUntil: members.trainingProofUntil }).from(members).where(eq(members.id, input.memberId));
  const statuses = new Map(record.statuses);
  statuses.set(input.memberId, await statusPeriods(tx, [input.memberId]).then((m) => m.get(input.memberId) ?? []));
  if (input.check({ ...record, statuses, persons: [...record.persons, { ...candidate, ...person }] }) === 'limit-exceeded') return { status: 'limit-exceeded' };
  const previous = own[0]?.membershipId ?? null;
  for (const entry of own) {
    await tx
      .update(clubMembershipMembers)
      .set({ validTo: addDays(input.from, -1) })
      .where(eq(clubMembershipMembers.id, entry.id));
  }
  await tx.insert(clubMembershipMembers).values({ id: uuidv7(), membershipId: input.membershipId, memberId: input.memberId, validFrom: input.from });
  return { status: 'added', previousMembershipId: previous };
}

export async function createMembershipInTx(tx: Tx, input: { memberId: string; modelKey: string; from: string; createdBy: string | null }): Promise<string> {
  const id = uuidv7();
  await tx.insert(clubMemberships).values({ id, payerMemberId: input.memberId, createdBy: input.createdBy });
  await tx.insert(clubMembershipModels).values({ id: uuidv7(), membershipId: id, modelKey: input.modelKey, validFrom: input.from, createdBy: input.createdBy });
  await tx.insert(clubMembershipMembers).values({ id: uuidv7(), membershipId: id, memberId: input.memberId, validFrom: input.from });
  return id;
}

@Injectable()
export class MembershipsRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  records(ids: readonly string[], visibility: Visibility): Promise<MembershipRecord[]> {
    return loadRecords(this.db, ids, visibility);
  }

  async currentOf(memberId: string, today: string): Promise<string | null> {
    const [row] = await this.db
      .select({ membershipId: clubMembershipMembers.membershipId })
      .from(clubMembershipMembers)
      .where(and(eq(clubMembershipMembers.memberId, memberId), activeFrom(today)))
      .orderBy(asc(clubMembershipMembers.validFrom))
      .limit(1);
    return row?.membershipId ?? null;
  }

  async withPerson(condition: SQL, since: string | null): Promise<string[]> {
    const rows = await this.db
      .selectDistinct({ id: clubMembershipMembers.membershipId })
      .from(clubMembershipMembers)
      .innerJoin(members, eq(members.id, clubMembershipMembers.memberId))
      .where(and(condition, since ? activeFrom(since) : undefined));
    return rows.map((r) => r.id);
  }

  async groupCandidates(readable: SQL, groupKeys: readonly string[], date: string, q: string | undefined, excludeMemberId: string | undefined, limit: number): Promise<string[]> {
    if (groupKeys.length === 0) return [];
    const pattern = q ? likePattern(q) : undefined;
    const rows = await this.db
      .selectDistinct({ id: clubMembershipMembers.membershipId, lastName: sql<string>`min(${members.lastName})` })
      .from(clubMembershipMembers)
      .innerJoin(members, eq(members.id, clubMembershipMembers.memberId))
      .innerJoin(
        clubMembershipModels,
        and(
          eq(clubMembershipModels.membershipId, clubMembershipMembers.membershipId),
          sql`${clubMembershipModels.validFrom} <= ${date}`,
          or(isNull(clubMembershipModels.validTo), gte(clubMembershipModels.validTo, date)),
        ),
      )
      .where(
        and(
          readable,
          activeFrom(date),
          inArray(clubMembershipModels.modelKey, [...groupKeys]),
          pattern ? or(like(members.firstName, pattern), like(members.lastName, pattern), like(sql`concat(${members.firstName}, ' ', ${members.lastName})`, pattern)) : undefined,
          excludeMemberId
            ? sql`not exists (select 1 from ${clubMembershipMembers} own where own.membership_id = ${clubMembershipMembers.membershipId} and own.member_id = ${excludeMemberId} and (own.valid_to is null or own.valid_to >= ${date}))`
            : undefined,
        ),
      )
      .groupBy(clubMembershipMembers.membershipId)
      .orderBy(sql`min(${members.lastName})`)
      .limit(limit);
    return rows.map((r) => r.id);
  }

  async matches(memberId: string, condition: SQL): Promise<boolean> {
    const [row] = await this.db
      .select({ id: members.id })
      .from(members)
      .where(and(eq(members.id, memberId), condition));
    return !!row;
  }

  async member(memberId: string) {
    const [row] = await this.db
      .select({ id: members.id, firstName: members.firstName, lastName: members.lastName, birthDate: members.birthDate, proofOn: members.trainingProofOn, proofUntil: members.trainingProofUntil })
      .from(members)
      .where(eq(members.id, memberId));
    return row;
  }

  async hadMembership(memberId: string): Promise<boolean> {
    const [row] = await this.db.select({ id: clubMembershipMembers.membershipId }).from(clubMembershipMembers).where(eq(clubMembershipMembers.memberId, memberId)).limit(1);
    return !!row;
  }

  guardianOptions(memberIds: readonly string[]) {
    if (memberIds.length === 0) return Promise.resolve([]);
    return this.db
      .select({ id: memberRelations.id, firstName: memberRelations.firstName, lastName: memberRelations.lastName })
      .from(memberRelations)
      .where(and(inArray(memberRelations.memberId, [...memberIds]), isNull(memberRelations.guardianMemberId)))
      .orderBy(asc(memberRelations.lastName), asc(memberRelations.firstName));
  }

  async relation(relationId: string) {
    const [row] = await this.db.select().from(memberRelations).where(eq(memberRelations.id, relationId));
    return row;
  }

  addPerson(input: JoinInput): Promise<AddPersonResult> {
    return this.db.transaction((tx) => joinInTx(tx, input));
  }

  removePerson(input: { membershipId: string; memberId: string; to: string; own: { modelKey: string; createdBy: string } | null }): Promise<{ status: 'removed'; ownMembershipId: string | null } | { status: 'not-found' | 'invalid-date' }> {
    return this.db.transaction(async (tx) => {
      if (!(await lockMembership(tx, input.membershipId))) return { status: 'not-found' };
      if (!(await lockMember(tx, input.memberId))) return { status: 'not-found' };
      const entries = await tx
        .select()
        .from(clubMembershipMembers)
        .where(and(eq(clubMembershipMembers.membershipId, input.membershipId), eq(clubMembershipMembers.memberId, input.memberId), activeFrom(input.to)));
      if (entries.length === 0) return { status: 'not-found' };
      if (entries.some((e) => e.validFrom > input.to)) return { status: 'invalid-date' };
      const later = await tx
        .select({ id: clubMembershipMembers.id })
        .from(clubMembershipMembers)
        .where(and(eq(clubMembershipMembers.memberId, input.memberId), sql`${clubMembershipMembers.validFrom} > ${input.to}`));
      if (input.own && later.length) return { status: 'invalid-date' };
      for (const entry of entries) await tx.update(clubMembershipMembers).set({ validTo: input.to }).where(eq(clubMembershipMembers.id, entry.id));
      const ownMembershipId = input.own ? await createMembershipInTx(tx, { memberId: input.memberId, modelKey: input.own.modelKey, from: addDays(input.to, 1), createdBy: input.own.createdBy }) : null;
      return { status: 'removed', ownMembershipId };
    });
  }

  changeModel(input: { membershipId: string; modelKey: string; from: string; createdBy: string; check: CountCheck }): Promise<{ status: 'changed'; before: string } | { status: 'not-found' | 'limit-exceeded' | 'invalid-date' | 'unchanged' }> {
    return this.db.transaction(async (tx) => {
      if (!(await lockMembership(tx, input.membershipId))) return { status: 'not-found' };
      const [record] = await loadRecords(tx, [input.membershipId]);
      const last = record.models.at(-1);
      if (!last) return { status: 'not-found' };
      if (input.from < last.validFrom) return { status: 'invalid-date' };
      const atFrom = [...record.models].reverse().find((m) => m.validFrom <= input.from) ?? last;
      if (atFrom.modelKey === input.modelKey && atFrom === last) return { status: 'unchanged' };
      const models = [...record.models.filter((m) => m !== last), ...(input.from === last.validFrom ? [] : [{ ...last, validTo: addDays(input.from, -1) }]), { modelKey: input.modelKey, validFrom: input.from, validTo: null }];
      if (input.check({ ...record, models }) === 'limit-exceeded') return { status: 'limit-exceeded' };
      if (input.from === last.validFrom) {
        await tx
          .update(clubMembershipModels)
          .set({ modelKey: input.modelKey })
          .where(and(eq(clubMembershipModels.membershipId, input.membershipId), eq(clubMembershipModels.validFrom, last.validFrom)));
      } else {
        await tx
          .update(clubMembershipModels)
          .set({ validTo: addDays(input.from, -1) })
          .where(and(eq(clubMembershipModels.membershipId, input.membershipId), eq(clubMembershipModels.validFrom, last.validFrom)));
        await tx.insert(clubMembershipModels).values({ id: uuidv7(), membershipId: input.membershipId, modelKey: input.modelKey, validFrom: input.from, createdBy: input.createdBy });
      }
      await tx.update(clubMemberships).set({ limitOverrideReason: null, limitOverrideAt: null, limitOverrideBy: null, updatedAt: new Date() }).where(eq(clubMemberships.id, input.membershipId));
      return { status: 'changed', before: atFrom.modelKey };
    });
  }

  setPayer(membershipId: string, payer: { memberId: string | null; relationId: string | null }): Promise<{ memberId: string | null; relationId: string | null } | 'not-found'> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx.select().from(clubMemberships).where(eq(clubMemberships.id, membershipId)).for('update');
      if (!row) return 'not-found';
      await tx.update(clubMemberships).set({ payerMemberId: payer.memberId, payerRelationId: payer.relationId, updatedAt: new Date() }).where(eq(clubMemberships.id, membershipId));
      return { memberId: row.payerMemberId, relationId: row.payerRelationId };
    });
  }

  overrideLimit(membershipId: string, reason: string, userId: string): Promise<{ before: string | null } | 'not-found'> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx.select().from(clubMemberships).where(eq(clubMemberships.id, membershipId)).for('update');
      if (!row) return 'not-found';
      await tx.update(clubMemberships).set({ limitOverrideReason: reason, limitOverrideAt: new Date(), limitOverrideBy: userId, updatedAt: new Date() }).where(eq(clubMemberships.id, membershipId));
      return { before: row.limitOverrideReason };
    });
  }

  createForMember(input: { memberId: string; modelKey: string; from: string; createdBy: string }): Promise<{ status: 'created'; id: string } | { status: 'not-found' | 'overlap' }> {
    return this.db.transaction(async (tx) => {
      if (!(await lockMember(tx, input.memberId))) return { status: 'not-found' };
      const [existing] = await tx
        .select({ id: clubMembershipMembers.id })
        .from(clubMembershipMembers)
        .where(and(eq(clubMembershipMembers.memberId, input.memberId), activeFrom(input.from)))
        .limit(1);
      if (existing) return { status: 'overlap' };
      return { status: 'created', id: await createMembershipInTx(tx, input) };
    });
  }

  recordProof(memberId: string, provedOn: string, until: string): Promise<{ provedOn: string | null; until: string | null } | 'not-found'> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx.select({ on: members.trainingProofOn, until: members.trainingProofUntil }).from(members).where(eq(members.id, memberId)).for('update');
      if (!row) return 'not-found';
      await tx.update(members).set({ trainingProofOn: provedOn, trainingProofUntil: until, updatedAt: new Date() }).where(eq(members.id, memberId));
      return { provedOn: row.on, until: row.until };
    });
  }
}
