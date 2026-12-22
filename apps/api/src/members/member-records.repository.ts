import { Inject, Injectable } from '@nestjs/common';
import { addDays, isMinorOn, type EmergencyContact, type MemberMasterFields } from '@vm-web/shared';
import { and, asc, count, desc, eq } from 'drizzle-orm';
import { alias } from 'drizzle-orm/mysql-core';
import { uuidv7 } from '../common/ids/uuid-v7';
import { DATABASE, type Database, type Tx } from '../db/database';
import { replaceRows } from '../db/table-helpers';
import { memberEmergencyContacts, memberEnsembles, memberRelations, members, memberStatusHistory, users } from '../db/schema';
import { blockUserAccount } from '../members-core/account-lock';
import { activeAssignment } from '../members-core/member-scope';
import { lockMember, relationValues, type GuardianToCreate } from './members.repository';
import { memberFieldValuesOf, writeMemberFieldValues } from '../member-settings/member-fields.repository';

const guardian = alias(members, 'guardian');

export const MASTER_FIELDS = ['firstName', 'lastName', 'birthDate', 'gender', 'email', 'phone', 'mobile', 'street', 'postalCode', 'city', 'entryDate'] as const;

export function masterFieldsOf(row: typeof members.$inferSelect): MemberMasterFields {
  return {
    firstName: row.firstName,
    lastName: row.lastName,
    birthDate: row.birthDate,
    gender: row.gender as MemberMasterFields['gender'],
    email: row.email,
    phone: row.phone,
    mobile: row.mobile,
    street: row.street,
    postalCode: row.postalCode,
    city: row.city,
    entryDate: row.entryDate,
  };
}

async function guardianCount(tx: Tx, memberId: string): Promise<number> {
  const [{ n }] = await tx.select({ n: count() }).from(memberRelations).where(eq(memberRelations.memberId, memberId));
  return n;
}

async function latestStatus(tx: Tx, memberId: string) {
  const [row] = await tx.select().from(memberStatusHistory).where(eq(memberStatusHistory.memberId, memberId)).orderBy(desc(memberStatusHistory.validFrom)).limit(1);
  return row;
}

export type StatusRow = typeof memberStatusHistory.$inferSelect;
export type EnsembleChange = {
  ensembleId: string;
  kind: 'added' | 'ended' | 'removed';
};

export interface ExitInput {
  exitedKey: string;
  exitDate: string;
  noticeDate: string | null;
  reasonKey: string;
  deviationReason: string | null;
  lockAccount: boolean;
  userId: string;
}

export type ExitResult = { status: 'exited'; before: StatusRow | undefined; lockedAccount: boolean } | { status: 'not-found' | 'already-exited' | 'date-conflict' | 'last-admin' };

@Injectable()
export class MemberRecordsRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async member(memberId: string) {
    const [row] = await this.db.select().from(members).where(eq(members.id, memberId));
    return row;
  }

  guardians(memberId: string) {
    return this.db
      .select({
        id: memberRelations.id,
        guardianMemberId: memberRelations.guardianMemberId,
        firstName: memberRelations.firstName,
        lastName: memberRelations.lastName,
        phone: memberRelations.phone,
        email: memberRelations.email,
        street: memberRelations.street,
        postalCode: memberRelations.postalCode,
        city: memberRelations.city,
        memberFirstName: guardian.firstName,
        memberLastName: guardian.lastName,
        memberPhone: guardian.phone,
        memberMobile: guardian.mobile,
        memberEmail: guardian.email,
        memberStreet: guardian.street,
        memberPostalCode: guardian.postalCode,
        memberCity: guardian.city,
      })
      .from(memberRelations)
      .leftJoin(guardian, eq(guardian.id, memberRelations.guardianMemberId))
      .where(eq(memberRelations.memberId, memberId))
      .orderBy(asc(memberRelations.createdAt), asc(memberRelations.id));
  }

  wards(memberId: string) {
    return this.db
      .select({
        id: members.id,
        firstName: members.firstName,
        lastName: members.lastName,
      })
      .from(memberRelations)
      .innerJoin(members, eq(members.id, memberRelations.memberId))
      .where(eq(memberRelations.guardianMemberId, memberId))
      .orderBy(asc(members.lastName), asc(members.firstName));
  }

  emergencyContacts(memberId: string) {
    return this.db
      .select({
        name: memberEmergencyContacts.name,
        phone: memberEmergencyContacts.phone,
        relation: memberEmergencyContacts.relation,
      })
      .from(memberEmergencyContacts)
      .where(eq(memberEmergencyContacts.memberId, memberId))
      .orderBy(asc(memberEmergencyContacts.position));
  }

  updateMasterData(
    memberId: string,
    fields: MemberMasterFields,
    today: string,
    customFields: { fieldIds: readonly string[]; values: Readonly<Record<string, unknown>> } | null,
  ): Promise<{ before: MemberMasterFields; beforeCustom: Record<string, unknown> } | 'not-found' | 'guardian-required'> {
    return this.db.transaction(async (tx) => {
      const row = await lockMember(tx, memberId);
      if (!row) return 'not-found';
      if (isMinorOn(fields.birthDate, today) && (await guardianCount(tx, memberId)) === 0) return 'guardian-required';
      const beforeCustom = (await memberFieldValuesOf(tx, [memberId])).get(memberId) ?? {};
      await tx
        .update(members)
        .set({ ...fields, updatedAt: new Date() })
        .where(eq(members.id, memberId));
      if (customFields) await writeMemberFieldValues(tx, memberId, customFields.fieldIds, customFields.values);
      return { before: masterFieldsOf(row), beforeCustom };
    });
  }

  addGuardian(memberId: string, input: GuardianToCreate): Promise<'added' | 'not-found' | 'duplicate'> {
    return this.db.transaction(async (tx) => {
      if (!(await lockMember(tx, memberId))) return 'not-found';
      if ('memberId' in input) {
        if (input.memberId === memberId) return 'duplicate';
        const [existing] = await tx
          .select({ id: memberRelations.id })
          .from(memberRelations)
          .where(and(eq(memberRelations.memberId, memberId), eq(memberRelations.guardianMemberId, input.memberId)));
        if (existing) return 'duplicate';
        const [target] = await tx.select({ id: members.id }).from(members).where(eq(members.id, input.memberId)).for('share');
        if (!target) return 'not-found';
      }
      await tx.insert(memberRelations).values(relationValues(memberId, input));
      return 'added';
    });
  }

  removeGuardian(memberId: string, relationId: string, today: string): Promise<{ removed: { name: string } } | 'not-found' | 'guardian-required'> {
    return this.db.transaction(async (tx) => {
      const member = await lockMember(tx, memberId);
      if (!member) return 'not-found';
      const [relation] = await tx
        .select({
          firstName: memberRelations.firstName,
          lastName: memberRelations.lastName,
          memberFirstName: guardian.firstName,
          memberLastName: guardian.lastName,
        })
        .from(memberRelations)
        .leftJoin(guardian, eq(guardian.id, memberRelations.guardianMemberId))
        .where(and(eq(memberRelations.id, relationId), eq(memberRelations.memberId, memberId)));
      if (!relation) return 'not-found';
      if (isMinorOn(member.birthDate, today) && (await guardianCount(tx, memberId)) <= 1) return 'guardian-required';
      await tx.delete(memberRelations).where(eq(memberRelations.id, relationId));
      const name = `${relation.memberFirstName ?? relation.firstName ?? ''} ${relation.memberLastName ?? relation.lastName ?? ''}`.trim();
      return { removed: { name } };
    });
  }

  replaceEmergencyContacts(memberId: string, items: readonly EmergencyContact[]): Promise<{ before: EmergencyContact[] } | 'not-found'> {
    return this.db.transaction(async (tx) => {
      if (!(await lockMember(tx, memberId))) return 'not-found';
      const before = await tx
        .select({
          name: memberEmergencyContacts.name,
          phone: memberEmergencyContacts.phone,
          relation: memberEmergencyContacts.relation,
        })
        .from(memberEmergencyContacts)
        .where(eq(memberEmergencyContacts.memberId, memberId))
        .orderBy(asc(memberEmergencyContacts.position));
      await replaceRows(
        tx,
        memberEmergencyContacts,
        eq(memberEmergencyContacts.memberId, memberId),
        items.map((item, position) => ({
          id: uuidv7(),
          memberId,
          ...item,
          position,
        })),
      );
      return { before };
    });
  }

  ensembleAssignments(memberId: string, today: string) {
    return this.db
      .select({
        id: memberEnsembles.id,
        ensembleId: memberEnsembles.ensembleId,
        validFrom: memberEnsembles.validFrom,
        validTo: memberEnsembles.validTo,
      })
      .from(memberEnsembles)
      .where(and(eq(memberEnsembles.memberId, memberId), activeAssignment(today)))
      .orderBy(asc(memberEnsembles.validFrom), asc(memberEnsembles.id));
  }

  changeEnsembles(memberId: string, add: readonly string[], remove: readonly string[], date: string, today: string): Promise<EnsembleChange[] | 'not-found'> {
    return this.db.transaction(async (tx) => {
      if (!(await lockMember(tx, memberId))) return 'not-found';
      const active = await tx
        .select()
        .from(memberEnsembles)
        .where(and(eq(memberEnsembles.memberId, memberId), activeAssignment(today)))
        .for('update');
      const changes: EnsembleChange[] = [];
      for (const ensembleId of new Set(remove)) {
        for (const row of active.filter((r) => r.ensembleId === ensembleId)) {
          if (row.validFrom >= date) {
            await tx.delete(memberEnsembles).where(eq(memberEnsembles.id, row.id));
            changes.push({ ensembleId, kind: 'removed' });
          } else {
            await tx
              .update(memberEnsembles)
              .set({ validTo: addDays(date, -1) })
              .where(eq(memberEnsembles.id, row.id));
            changes.push({ ensembleId, kind: 'ended' });
          }
        }
      }
      const removed = new Set(remove);
      for (const ensembleId of new Set(add)) {
        if (!removed.has(ensembleId) && active.some((r) => r.ensembleId === ensembleId)) continue;
        await tx.insert(memberEnsembles).values({ id: uuidv7(), memberId, ensembleId, validFrom: date });
        changes.push({ ensembleId, kind: 'added' });
      }
      return changes;
    });
  }

  changeStatus(memberId: string, statusKey: string, validFrom: string, userId: string): Promise<{ before: StatusRow | undefined } | 'not-found' | 'date-conflict'> {
    return this.db.transaction(async (tx) => {
      if (!(await lockMember(tx, memberId))) return 'not-found';
      const latest = await latestStatus(tx, memberId);
      if (latest && validFrom <= latest.validFrom) return 'date-conflict';
      if (latest)
        await tx
          .update(memberStatusHistory)
          .set({ validTo: addDays(validFrom, -1) })
          .where(eq(memberStatusHistory.id, latest.id));
      await tx.insert(memberStatusHistory).values({
        id: uuidv7(),
        memberId,
        statusKey,
        validFrom,
        createdBy: userId,
      });
      return { before: latest };
    });
  }

  exit(memberId: string, input: ExitInput): Promise<ExitResult> {
    return this.db.transaction(async (tx) => {
      const member = await lockMember(tx, memberId);
      if (!member) return { status: 'not-found' };
      const latest = await latestStatus(tx, memberId);
      if (latest?.statusKey === input.exitedKey) return { status: 'already-exited' };
      const exitedFrom = addDays(input.exitDate, 1);
      if (latest && exitedFrom <= latest.validFrom) return { status: 'date-conflict' };
      const lockedAccount = input.lockAccount && member.accountUserId !== null && (await blockUserAccount(tx, member.accountUserId));
      if (lockedAccount === null) return { status: 'last-admin' };
      if (latest) await tx.update(memberStatusHistory).set({ validTo: input.exitDate }).where(eq(memberStatusHistory.id, latest.id));
      await tx.insert(memberStatusHistory).values({
        id: uuidv7(),
        memberId,
        statusKey: input.exitedKey,
        validFrom: exitedFrom,
        exitReasonKey: input.reasonKey,
        noticeDate: input.noticeDate,
        deviationReason: input.deviationReason,
        createdBy: input.userId,
      });
      return {
        status: 'exited',
        before: latest,
        lockedAccount: !!lockedAccount,
      };
    });
  }

  async accountOf(memberId: string) {
    const [row] = await this.db.select({ id: users.id, name: users.name, status: users.status }).from(members).innerJoin(users, eq(users.id, members.accountUserId)).where(eq(members.id, memberId));
    return row;
  }
}
