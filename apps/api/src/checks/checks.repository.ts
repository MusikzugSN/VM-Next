import { Inject, Injectable } from "@nestjs/common";
import { FORM_CODE_LIMITS } from "@vm-web/shared";
import {
  and,
  asc,
  eq,
  isNotNull,
  isNull,
  lte,
  sql,
  type SQL,
} from "drizzle-orm";
import { DATABASE, type Database } from "../db/database";
import {
  clubMembershipMembers,
  consentForms,
  criminalRecordNotes,
  memberQualifications,
  memberRelations,
  members,
  qualificationTypes,
} from "../db/schema";

function currentStatus(today: string): SQL<string | null> {
  return sql<
    string | null
  >`(select h.status_key from member_status_history h where h.member_id = members.id and h.valid_from <= ${today} order by h.valid_from desc limit 1)`;
}

@Injectable()
export class ChecksRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  qualityRows(writable: SQL, today: string, exitedKey: string) {
    const status = currentStatus(today);
    return this.db
      .select({
        id: members.id,
        firstName: members.firstName,
        lastName: members.lastName,
        birthDate: members.birthDate,
        entryDate: members.entryDate,
        street: members.street,
        postalCode: members.postalCode,
        city: members.city,
        email: members.email,
        guardians: sql<number>`(select count(*) from ${memberRelations} where ${memberRelations.memberId} = members.id)`,
        hasMembership: sql<number>`exists (select 1 from ${clubMembershipMembers} where ${clubMembershipMembers.memberId} = members.id and ${clubMembershipMembers.validFrom} <= ${today} and (${clubMembershipMembers.validTo} is null or ${clubMembershipMembers.validTo} >= ${today}))`,
      })
      .from(members)
      .where(
        and(writable, sql`(${status} is null or ${status} <> ${exitedKey})`),
      )
      .orderBy(asc(members.lastName), asc(members.firstName), asc(members.id));
  }

  async latestForms(
    writable: SQL,
    today: string,
    exitedKey: string,
  ): Promise<Array<{ memberId: string; state: "open" | "expired" }>> {
    const status = currentStatus(today);
    const rows = await this.db
      .select({
        memberId: consentForms.memberId,
        expired: sql<number>`${consentForms.validUntil} < ${today} or ${consentForms.failedAttempts} >= ${FORM_CODE_LIMITS.maxAttempts}`,
      })
      .from(consentForms)
      .innerJoin(members, eq(members.id, consentForms.memberId))
      .where(
        and(
          writable,
          isNull(members.reducedAt),
          isNull(consentForms.usedAt),
          isNull(consentForms.invalidatedAt),
          sql`(${status} is null or ${status} <> ${exitedKey})`,
          sql`not exists (select 1 from consent_forms newer where newer.member_id = ${consentForms.memberId} and newer.id > ${consentForms.id})`,
        ),
      );
    return rows.map((r) => ({
      memberId: r.memberId,
      state: Number(r.expired) === 1 ? "expired" : "open",
    }));
  }

  proofRows(writable: SQL, today: string, until: string, exitedKey: string) {
    const status = currentStatus(today);
    return this.db
      .select({
        id: members.id,
        firstName: members.firstName,
        lastName: members.lastName,
        birthDate: members.birthDate,
        proofUntil: members.trainingProofUntil,
      })
      .from(members)
      .where(
        and(
          writable,
          isNotNull(members.trainingProofUntil),
          lte(members.trainingProofUntil, until),
          sql`(${status} is null or ${status} <> ${exitedKey})`,
        ),
      )
      .orderBy(asc(members.trainingProofUntil), asc(members.lastName));
  }

  qualificationRows(writable: SQL, today: string, exitedKey: string) {
    const status = currentStatus(today);
    return this.db
      .select({
        memberId: members.id,
        firstName: members.firstName,
        lastName: members.lastName,
        typeId: memberQualifications.typeId,
        typeName: qualificationTypes.name,
        validUntil: memberQualifications.validUntil,
        reminderMonths: qualificationTypes.reminderMonths,
      })
      .from(memberQualifications)
      .innerJoin(members, eq(members.id, memberQualifications.memberId))
      .innerJoin(
        qualificationTypes,
        eq(qualificationTypes.id, memberQualifications.typeId),
      )
      .where(
        and(
          writable,
          isNull(qualificationTypes.archivedAt),
          sql`(${status} is null or ${status} <> ${exitedKey})`,
        ),
      );
  }

  criminalRecordRows(
    writable: SQL,
    today: string,
    until: string,
    exitedKey: string,
  ) {
    const status = currentStatus(today);
    return this.db
      .select({
        memberId: members.id,
        firstName: members.firstName,
        lastName: members.lastName,
        resubmitOn: criminalRecordNotes.resubmitOn,
      })
      .from(criminalRecordNotes)
      .innerJoin(members, eq(members.id, criminalRecordNotes.memberId))
      .where(
        and(
          writable,
          lte(criminalRecordNotes.resubmitOn, until),
          sql`not exists (select 1 from criminal_record_notes n2 where n2.member_id = ${criminalRecordNotes.memberId} and n2.inspected_on > ${criminalRecordNotes.inspectedOn})`,
          sql`(${status} is null or ${status} <> ${exitedKey})`,
        ),
      )
      .orderBy(asc(criminalRecordNotes.resubmitOn));
  }
}
