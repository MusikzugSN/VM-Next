import { Inject, Injectable } from '@nestjs/common';
import { asc, eq } from 'drizzle-orm';
import { alias } from 'drizzle-orm/mysql-core';
import { DATABASE, type Database } from '../db/database';
import {
  changeRequests,
  clubMembershipMembers,
  clubMembershipModels,
  criminalRecordNotes,
  ensembles,
  memberEmergencyContacts,
  memberEnsembles,
  memberHonors,
  memberOffices,
  memberQualifications,
  memberRelations,
  members,
  memberStatusHistory,
  qualificationTypes,
  users,
} from '../db/schema';

const guardian = alias(members, 'guardian');

@Injectable()
export class DataExportRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async collect(memberId: string) {
    const [member] = await this.db.select().from(members).where(eq(members.id, memberId));
    if (!member) return null;
    const [statuses, assignments, memberships, relations, emergency, qualifications, criminal, offices, honors, requests, account] = await Promise.all([
      this.db.select().from(memberStatusHistory).where(eq(memberStatusHistory.memberId, memberId)).orderBy(asc(memberStatusHistory.validFrom)),
      this.db
        .select({ name: ensembles.name, validFrom: memberEnsembles.validFrom, validTo: memberEnsembles.validTo })
        .from(memberEnsembles)
        .innerJoin(ensembles, eq(ensembles.id, memberEnsembles.ensembleId))
        .where(eq(memberEnsembles.memberId, memberId))
        .orderBy(asc(memberEnsembles.validFrom)),
      this.db
        .select({ modelKey: clubMembershipModels.modelKey, modelFrom: clubMembershipModels.validFrom, modelTo: clubMembershipModels.validTo, from: clubMembershipMembers.validFrom, to: clubMembershipMembers.validTo })
        .from(clubMembershipMembers)
        .innerJoin(clubMembershipModels, eq(clubMembershipModels.membershipId, clubMembershipMembers.membershipId))
        .where(eq(clubMembershipMembers.memberId, memberId))
        .orderBy(asc(clubMembershipModels.validFrom)),
      this.db
        .select({ firstName: memberRelations.firstName, lastName: memberRelations.lastName, phone: memberRelations.phone, email: memberRelations.email, street: memberRelations.street, postalCode: memberRelations.postalCode, city: memberRelations.city, mFirst: guardian.firstName, mLast: guardian.lastName })
        .from(memberRelations)
        .leftJoin(guardian, eq(guardian.id, memberRelations.guardianMemberId))
        .where(eq(memberRelations.memberId, memberId)),
      this.db.select().from(memberEmergencyContacts).where(eq(memberEmergencyContacts.memberId, memberId)).orderBy(asc(memberEmergencyContacts.position)),
      this.db
        .select({ name: qualificationTypes.name, typeId: memberQualifications.typeId, acquiredOn: memberQualifications.acquiredOn, validUntil: memberQualifications.validUntil, reminderMonths: qualificationTypes.reminderMonths })
        .from(memberQualifications)
        .innerJoin(qualificationTypes, eq(qualificationTypes.id, memberQualifications.typeId))
        .where(eq(memberQualifications.memberId, memberId))
        .orderBy(asc(memberQualifications.acquiredOn)),
      this.db.select().from(criminalRecordNotes).where(eq(criminalRecordNotes.memberId, memberId)).orderBy(asc(criminalRecordNotes.inspectedOn)),
      this.db.select().from(memberOffices).where(eq(memberOffices.memberId, memberId)).orderBy(asc(memberOffices.validFrom)),
      this.db.select().from(memberHonors).where(eq(memberHonors.memberId, memberId)).orderBy(asc(memberHonors.awardedOn)),
      this.db.select().from(changeRequests).where(eq(changeRequests.memberId, memberId)).orderBy(asc(changeRequests.createdAt)),
      member.accountUserId ? this.db.select({ name: users.name, email: users.email, lastLoginAt: users.lastLoginAt }).from(users).where(eq(users.id, member.accountUserId)) : Promise.resolve([]),
    ]);
    return { member, statuses, assignments, memberships, relations, emergency, qualifications, criminal, offices, honors, requests, account: account[0] ?? null };
  }
}
