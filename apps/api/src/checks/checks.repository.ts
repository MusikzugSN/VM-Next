import { Inject, Injectable } from '@nestjs/common';
import { and, asc, isNotNull, lte, sql, type SQL } from 'drizzle-orm';
import { DATABASE, type Database } from '../db/database';
import { clubMembershipMembers, memberRelations, members } from '../db/schema';

function currentStatus(today: string): SQL<string | null> {
  return sql<string | null>`(select h.status_key from member_status_history h where h.member_id = members.id and h.valid_from <= ${today} order by h.valid_from desc limit 1)`;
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
      .where(and(writable, sql`(${status} is null or ${status} <> ${exitedKey})`))
      .orderBy(asc(members.lastName), asc(members.firstName), asc(members.id));
  }

  proofRows(writable: SQL, today: string, until: string, exitedKey: string) {
    const status = currentStatus(today);
    return this.db
      .select({ id: members.id, firstName: members.firstName, lastName: members.lastName, birthDate: members.birthDate, proofUntil: members.trainingProofUntil })
      .from(members)
      .where(and(writable, isNotNull(members.trainingProofUntil), lte(members.trainingProofUntil, until), sql`(${status} is null or ${status} <> ${exitedKey})`))
      .orderBy(asc(members.trainingProofUntil), asc(members.lastName));
  }
}
