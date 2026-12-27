import { Inject, Injectable } from '@nestjs/common';
import { asc, eq, inArray } from 'drizzle-orm';
import { alias } from 'drizzle-orm/mysql-core';
import { DATABASE, type Database } from '../db/database';
import { claimStatus } from '../accounting/claims.repository';
import {
  accountingClaimItems,
  accountingClaims,
  accountingDonationCertificates,
  accountingEntries,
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
    const [statuses, assignments, memberships, relations, emergency, qualifications, criminal, offices, honors, requests, account, claims] = await Promise.all([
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
      member.accountUserId ? this.claims(member.accountUserId) : Promise.resolve([]),
    ]);
    return { member, statuses, assignments, memberships, relations, emergency, qualifications, criminal, offices, honors, requests, account: account[0] ?? null, claims };
  }

  private async claims(userId: string) {
    const rows = await this.db
      .select({
        id: accountingClaims.id,
        title: accountingClaims.title,
        ensemble: ensembles.name,
        submittedAt: accountingClaims.submittedAt,
        amountCents: accountingClaims.amountCents,
        waived: accountingClaims.waived,
        status: claimStatus,
        iban: accountingClaims.iban,
        rejectReason: accountingClaims.rejectReason,
      })
      .from(accountingClaims)
      .innerJoin(ensembles, eq(ensembles.id, accountingClaims.ensembleId))
      .leftJoin(accountingEntries, eq(accountingEntries.id, accountingClaims.entryId))
      .where(eq(accountingClaims.submittedBy, userId))
      .orderBy(asc(accountingClaims.id));
    if (!rows.length) return [];
    const items = await this.db
      .select({ claimId: accountingClaimItems.claimId, text: accountingClaimItems.text, spentOn: accountingClaimItems.spentOn, amountCents: accountingClaimItems.amountCents, km: accountingClaimItems.km, missingReason: accountingClaimItems.missingReason })
      .from(accountingClaimItems)
      .where(inArray(accountingClaimItems.claimId, rows.map((row) => row.id)))
      .orderBy(asc(accountingClaimItems.position));
    const certificates = await this.db
      .select({ claimId: accountingDonationCertificates.claimId, issuedOn: accountingDonationCertificates.issuedOn, voidedAt: accountingDonationCertificates.voidedAt })
      .from(accountingDonationCertificates)
      .where(inArray(accountingDonationCertificates.claimId, rows.map((row) => row.id)))
      .orderBy(asc(accountingDonationCertificates.id));
    return rows.map(({ id, ...claim }) => ({
      ...claim,
      certificates: certificates.filter((certificate) => certificate.claimId === id).map(({ issuedOn, voidedAt }) => ({ issuedOn, valid: voidedAt === null })),
      items: items.filter((item) => item.claimId === id).map(({ text, spentOn, amountCents, km, missingReason }) => ({ text, spentOn, amountCents, km, missingReason })),
    }));
  }
}
