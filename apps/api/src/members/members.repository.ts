import { Inject, Injectable } from "@nestjs/common";
import type {
  EnsembleOption,
  MemberFilterHint,
  MemberHint,
  MemberMasterFields,
} from "@vm-web/shared";
import {
  DEFAULT_REMINDER_MONTHS,
  REQUIRED_MEMBER_FIELDS,
} from "@vm-web/shared";
import {
  and,
  asc,
  count,
  desc,
  eq,
  inArray,
  isNull,
  like,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import type { CursorKey } from "../common/pagination/cursor";
import { activeEnsembleOptions } from "../common/ensemble-tree";
import { uuidv7 } from "../common/ids/uuid-v7";
import { likePattern } from "../common/sql";
import { DATABASE, type Database, type Tx } from "../db/database";
import {
  consentTypes,
  FIELD_ENTITY,
  fieldDefinitions,
  memberConsents,
  memberEnsembles,
  memberFieldValues,
  memberQualifications,
  memberRelations,
  members,
  memberStatusHistory,
  qualificationTypes,
  users,
} from "../db/schema";
import { allocateMemberNumber } from "../member-settings/member-number.repository";
import { writeMemberFieldValues } from "../member-settings/member-fields.repository";
import { activeAssignment } from "../members-core/member-scope";
import {
  createMembershipInTx,
  joinInTx,
  type CountCheck,
} from "../memberships/memberships.repository";

function currentStatusKey(today: string): SQL<string | null> {
  return sql<
    string | null
  >`(select h.status_key from member_status_history h where h.member_id = members.id and h.valid_from <= ${today} order by h.valid_from desc limit 1)`;
}

function currentModelKey(today: string): SQL<string | null> {
  return sql<
    string | null
  >`(select m.model_key from club_membership_members e join club_membership_models m on m.membership_id = e.membership_id and m.valid_from <= ${today} and (m.valid_to is null or m.valid_to >= ${today}) where e.member_id = members.id and e.valid_from <= ${today} and (e.valid_to is null or e.valid_to >= ${today}) order by e.valid_from desc limit 1)`;
}

const LATEST_QUALIFICATION = sql.raw(
  "not exists (select 1 from member_qualifications q2 where q2.member_id = q.member_id and q2.type_id = q.type_id and (q2.valid_until is null or q2.valid_until > q.valid_until))",
);

export function missingRequiredInfo(today: string): SQL {
  const minorWithoutGuardian = sql`(${members.birthDate} > date_sub(${today}, interval 18 year) and not exists (select 1 from ${memberRelations} where ${memberRelations.memberId} = ${members.id}))`;
  const requiredFieldWithoutValue = sql`exists (select 1 from ${fieldDefinitions} where ${fieldDefinitions.entity} = ${FIELD_ENTITY.member} and ${fieldDefinitions.required} = true and not exists (select 1 from ${memberFieldValues} where ${memberFieldValues.memberId} = ${members.id} and ${memberFieldValues.fieldId} = ${fieldDefinitions.id}))`;
  return or(
    ...REQUIRED_MEMBER_FIELDS.map((field) => isNull(members[field])),
    minorWithoutGuardian,
    requiredFieldWithoutValue,
  ) as SQL;
}

function hintCondition(hint: MemberFilterHint, today: string): SQL {
  if (hint === "open-consents") return openConsents();
  return hint === "missing-required"
    ? missingRequiredInfo(today)
    : qualificationHint(hint, today);
}

export function openConsents(): SQL {
  return sql`exists (select 1 from ${consentTypes} where ${consentTypes.archivedAt} is null and not exists (select 1 from ${memberConsents} where ${memberConsents.memberId} = ${members.id} and ${memberConsents.consentTypeId} = ${consentTypes.id}))`;
}

export function qualificationHint(hint: MemberHint, today: string): SQL {
  const window =
    hint === "qualification-expired"
      ? sql`q.valid_until < ${today}`
      : sql`q.valid_until >= ${today} and q.valid_until <= date_add(${today}, interval coalesce(t.reminder_months, ${DEFAULT_REMINDER_MONTHS}) month)`;
  return sql`exists (select 1 from member_qualifications q join qualification_types t on t.id = q.type_id where q.member_id = members.id and t.archived_at is null and q.valid_until is not null and ${window} and ${LATEST_QUALIFICATION})`;
}

export type JoinFailure = Error & {
  joinStatus: "not-found" | "limit-exceeded" | "overlap";
};

export function isJoinFailure(error: unknown): error is JoinFailure {
  return error instanceof Error && "joinStatus" in error;
}

export type NewMembership =
  | { kind: "new"; modelKey: string }
  | { kind: "join"; membershipId: string; check: CountCheck }
  | null;

export interface MemberListIdsFilter {
  visible: SQL;
  today: string;
  q?: string;
  ensembleId?: string;
  status?: string;
  modelKey?: string;
  hint?: MemberFilterHint;
  showExited: boolean;
  exitedKey: string;
  sort: "name" | "number";
}

export interface MemberListFilter extends MemberListIdsFilter {
  cursor: CursorKey | undefined;
  limit: number;
}

export type GuardianToCreate =
  | { memberId: string }
  | {
      firstName: string;
      lastName: string;
      phone: string | null;
      email: string | null;
      street: string | null;
      postalCode: string | null;
      city: string | null;
    };

export interface NewMember {
  fields: MemberMasterFields;
  ensembleIds: readonly string[];
  statusKey: string;
  statusFrom: string;
  guardians: readonly GuardianToCreate[];
  membership: NewMembership;
  createdBy: string;
  origin?: string;
  memberNumber?: string | null;
  customFields: {
    fieldIds: readonly string[];
    values: Readonly<Record<string, unknown>>;
  };
}

export function relationValues(memberId: string, guardian: GuardianToCreate) {
  return "memberId" in guardian
    ? { id: uuidv7(), memberId, guardianMemberId: guardian.memberId }
    : {
        id: uuidv7(),
        memberId,
        firstName: guardian.firstName,
        lastName: guardian.lastName,
        phone: guardian.phone,
        email: guardian.email,
        street: guardian.street,
        postalCode: guardian.postalCode,
        city: guardian.city,
      };
}

export async function lockMember(tx: Tx, memberId: string) {
  const [row] = await tx
    .select()
    .from(members)
    .where(eq(members.id, memberId))
    .for("update");
  return row;
}

function listCondition(filter: MemberListIdsFilter): SQL | undefined {
  const status = currentStatusKey(filter.today);
  const model = currentModelKey(filter.today);
  const q = filter.q ? likePattern(filter.q) : undefined;
  const statusFilter = filter.status
    ? sql`${status} = ${filter.status}`
    : filter.showExited
      ? undefined
      : sql`(${status} is null or ${status} <> ${filter.exitedKey})`;
  return and(
    filter.visible,
    q
      ? or(
          like(members.firstName, q),
          like(members.lastName, q),
          like(sql`concat(${members.firstName}, ' ', ${members.lastName})`, q),
          like(members.email, q),
          like(members.memberNumber, q),
        )
      : undefined,
    filter.ensembleId
      ? sql`exists (select 1 from ${memberEnsembles} where ${memberEnsembles.memberId} = ${members.id} and ${memberEnsembles.ensembleId} = ${filter.ensembleId} and ${activeAssignment(filter.today)})`
      : undefined,
    statusFilter,
    filter.modelKey ? sql`${model} = ${filter.modelKey}` : undefined,
    filter.hint ? hintCondition(filter.hint, filter.today) : undefined,
  );
}

function listOrder(sort: "name" | "number") {
  return sort === "name"
    ? [
        sql`lower(${members.lastName})`,
        sql`lower(${members.firstName})`,
        asc(members.id),
      ]
    : [asc(members.memberNumber), asc(members.id)];
}

@Injectable()
export class MembersRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  ensembleOptions(ensembleIds: readonly string[]): Promise<EnsembleOption[]> {
    return activeEnsembleOptions(this.db, ensembleIds);
  }

  list(filter: MemberListFilter) {
    const status = currentStatusKey(filter.today);
    const model = currentModelKey(filter.today);
    const cursor = filter.cursor;
    const keyset =
      cursor && filter.sort === "name"
        ? sql`(lower(${members.lastName}), lower(${members.firstName}), ${members.id}) > (${cursor[0]}, ${cursor[1]}, ${cursor[2]})`
        : cursor
          ? sql`(${members.memberNumber}, ${members.id}) > (${cursor[0]}, ${cursor[1]})`
          : undefined;
    return this.db
      .select({
        id: members.id,
        memberNumber: members.memberNumber,
        firstName: members.firstName,
        lastName: members.lastName,
        email: members.email,
        birthDate: members.birthDate,
        entryDate: members.entryDate,
        statusKey: status,
        modelKey: model,
        missingRequired: sql<number>`case when ${missingRequiredInfo(filter.today)} then 1 else 0 end`,
        sortLast: sql<string>`lower(${members.lastName})`,
        sortFirst: sql<string>`lower(${members.firstName})`,
      })
      .from(members)
      .where(and(listCondition(filter), keyset))
      .orderBy(...listOrder(filter.sort))
      .limit(filter.limit + 1);
  }

  async listIds(
    filter: MemberListIdsFilter,
    limit: number,
  ): Promise<{ ids: string[]; total: number }> {
    const where = listCondition(filter);
    const [rows, [counted]] = await Promise.all([
      this.db
        .select({ id: members.id })
        .from(members)
        .where(where)
        .orderBy(...listOrder(filter.sort))
        .limit(limit),
      this.db.select({ total: count() }).from(members).where(where),
    ]);
    return { ids: rows.map((r) => r.id), total: Number(counted?.total ?? 0) };
  }

  qualificationValidity(memberIds: readonly string[]) {
    if (memberIds.length === 0) return Promise.resolve([]);
    return this.db
      .select({
        memberId: memberQualifications.memberId,
        typeId: memberQualifications.typeId,
        validUntil: memberQualifications.validUntil,
        reminderMonths: qualificationTypes.reminderMonths,
      })
      .from(memberQualifications)
      .innerJoin(
        qualificationTypes,
        eq(qualificationTypes.id, memberQualifications.typeId),
      )
      .where(
        and(
          inArray(memberQualifications.memberId, [...memberIds]),
          isNull(qualificationTypes.archivedAt),
        ),
      );
  }

  async activeEnsembles(
    memberIds: readonly string[],
    today: string,
  ): Promise<Array<{ memberId: string; ensembleId: string }>> {
    if (memberIds.length === 0) return [];
    return this.db
      .select({
        memberId: memberEnsembles.memberId,
        ensembleId: memberEnsembles.ensembleId,
      })
      .from(memberEnsembles)
      .where(
        and(
          inArray(memberEnsembles.memberId, [...memberIds]),
          activeAssignment(today),
        ),
      );
  }

  duplicates(
    visible: SQL,
    firstName: string,
    lastName: string,
    birthDate: string | undefined,
  ) {
    const sameName = and(
      sql`lower(${members.firstName}) = lower(${firstName})`,
      sql`lower(${members.lastName}) = lower(${lastName})`,
    );
    const sameBirth = birthDate
      ? and(
          eq(members.birthDate, birthDate),
          sql`lower(${members.lastName}) = lower(${lastName})`,
        )
      : undefined;
    return this.db
      .select({
        id: members.id,
        firstName: members.firstName,
        lastName: members.lastName,
        memberNumber: members.memberNumber,
        birthDate: members.birthDate,
      })
      .from(members)
      .where(and(visible, or(sameName, sameBirth)))
      .orderBy(asc(members.memberNumber))
      .limit(10);
  }

  async visibleIds(visible: SQL, ids: readonly string[]): Promise<Set<string>> {
    if (ids.length === 0) return new Set();
    const rows = await this.db
      .select({ id: members.id })
      .from(members)
      .where(and(visible, inArray(members.id, [...ids])));
    return new Set(rows.map((r) => r.id));
  }

  create(input: NewMember): Promise<{ id: string; memberNumber: string }> {
    return this.db.transaction(async (tx) => {
      const id = uuidv7();
      const memberNumber =
        input.memberNumber || (await allocateMemberNumber(tx));
      await tx
        .insert(members)
        .values({
          id,
          memberNumber,
          ...input.fields,
          origin: input.origin ?? "manual",
        });
      if (input.ensembleIds.length) {
        await tx.insert(memberEnsembles).values(
          input.ensembleIds.map((ensembleId) => ({
            id: uuidv7(),
            memberId: id,
            ensembleId,
            validFrom: input.statusFrom,
          })),
        );
      }
      await tx.insert(memberStatusHistory).values({
        id: uuidv7(),
        memberId: id,
        statusKey: input.statusKey,
        validFrom: input.statusFrom,
        createdBy: input.createdBy,
      });
      await writeMemberFieldValues(
        tx,
        id,
        input.customFields.fieldIds,
        input.customFields.values,
      );
      if (input.guardians.length)
        await tx
          .insert(memberRelations)
          .values(input.guardians.map((g) => relationValues(id, g)));
      if (input.membership?.kind === "new")
        await createMembershipInTx(tx, {
          memberId: id,
          modelKey: input.membership.modelKey,
          from: input.statusFrom,
          createdBy: input.createdBy,
        });
      if (input.membership?.kind === "join") {
        const joined = await joinInTx(tx, {
          membershipId: input.membership.membershipId,
          memberId: id,
          from: input.statusFrom,
          check: input.membership.check,
        });
        if (joined.status !== "added")
          throw Object.assign(new Error(joined.status), {
            joinStatus: joined.status,
          });
      }
      return { id, memberNumber };
    });
  }

  async header(memberId: string, today: string) {
    const [row] = await this.db
      .select({
        missingRequired: sql<number>`case when ${missingRequiredInfo(today)} then 1 else 0 end`,
        id: members.id,
        memberNumber: members.memberNumber,
        firstName: members.firstName,
        lastName: members.lastName,
        birthDate: members.birthDate,
        entryDate: members.entryDate,
        accountStatus: users.status,
      })
      .from(members)
      .leftJoin(users, eq(users.id, members.accountUserId))
      .where(eq(members.id, memberId));
    return row;
  }

  statusRows(memberId: string) {
    return this.db
      .select()
      .from(memberStatusHistory)
      .where(eq(memberStatusHistory.memberId, memberId))
      .orderBy(desc(memberStatusHistory.validFrom));
  }

  delete(
    memberId: string,
    check: (member: { firstName: string; lastName: string }) => void,
  ): Promise<{ firstName: string; lastName: string } | "not-found"> {
    return this.db.transaction(async (tx) => {
      const member = await lockMember(tx, memberId);
      if (!member) return "not-found";
      check(member);
      await keepGuardianAsPerson(tx, member);
      await tx.delete(members).where(eq(members.id, memberId));
      return { firstName: member.firstName, lastName: member.lastName };
    });
  }
}

export async function keepGuardianAsPerson(tx: Tx, member: typeof members.$inferSelect): Promise<void> {
  await tx
    .update(memberRelations)
    .set({
      guardianMemberId: null,
      firstName: member.firstName,
      lastName: member.lastName,
      phone: member.mobile ?? member.phone,
      email: member.email,
      street: member.street,
      postalCode: member.postalCode,
      city: member.city,
    })
    .where(eq(memberRelations.guardianMemberId, member.id));
}
