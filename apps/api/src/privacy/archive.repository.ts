import { Inject, Injectable } from '@nestjs/common';
import { EXITED_STATUS_KEY } from '@vm-web/shared';
import { and, asc, desc, eq, inArray, lte, sql, type SQL } from 'drizzle-orm';
import { DATABASE, type Database } from '../db/database';
import {
  changeRequests,
  clubMembershipMembers,
  criminalRecordNotes,
  ensembles,
  honorProposals,
  memberConsents,
  memberEmergencyContacts,
  memberEnsembles,
  memberOffices,
  memberFieldValues,
  memberQualifications,
  memberRelations,
  members,
  memberStatusHistory,
  consentForms,
} from '../db/schema';

const latestStatus = sql<string | null>`(select h.status_key from member_status_history h where h.member_id = members.id order by h.valid_from desc limit 1)`;

export type ReduceResult = 'reduced' | 'already-reduced' | 'not-exited';

@Injectable()
export class ArchiveRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async exited(condition: SQL | undefined, today: string) {
    const rows = await this.db
      .select({
        id: members.id,
        firstName: members.firstName,
        lastName: members.lastName,
        entryDate: members.entryDate,
        reducedAt: members.reducedAt,
        exit: { validFrom: memberStatusHistory.validFrom, reasonKey: memberStatusHistory.exitReasonKey },
      })
      .from(members)
      .innerJoin(
        memberStatusHistory,
        and(eq(memberStatusHistory.memberId, members.id), eq(memberStatusHistory.statusKey, EXITED_STATUS_KEY), sql`${memberStatusHistory.validFrom} = (select max(h2.valid_from) from member_status_history h2 where h2.member_id = members.id)`),
      )
      .where(and(condition, sql`${latestStatus} = ${EXITED_STATUS_KEY}`, lte(memberStatusHistory.validFrom, today)))
      .orderBy(asc(memberStatusHistory.validFrom), asc(members.lastName));
    const ids = rows.map((r) => r.id);
    const assigned = ids.length
      ? await this.db
          .select({ memberId: memberEnsembles.memberId, name: ensembles.name, validTo: memberEnsembles.validTo })
          .from(memberEnsembles)
          .innerJoin(ensembles, eq(ensembles.id, memberEnsembles.ensembleId))
          .where(inArray(memberEnsembles.memberId, ids))
      : [];
    return rows.map((r) => ({ ...r, ensembles: assigned.filter((a) => a.memberId === r.id).map((a) => a.name) }));
  }

  reduce(memberId: string, keepOffices: boolean, today: string): Promise<ReduceResult> {
    return this.db.transaction(async (tx) => {
      const [member] = await tx.select({ id: members.id, reducedAt: members.reducedAt }).from(members).where(eq(members.id, memberId)).for('update');
      if (!member) return 'not-exited';
      if (member.reducedAt) return 'already-reduced';
      const [latest] = await tx
        .select({ statusKey: memberStatusHistory.statusKey, validFrom: memberStatusHistory.validFrom })
        .from(memberStatusHistory)
        .where(eq(memberStatusHistory.memberId, memberId))
        .orderBy(desc(memberStatusHistory.validFrom))
        .limit(1);
      if (latest?.statusKey !== EXITED_STATUS_KEY || latest.validFrom > today) return 'not-exited';
      for (const table of [memberFieldValues, memberRelations, memberEmergencyContacts, memberQualifications, criminalRecordNotes, memberConsents, changeRequests, honorProposals, clubMembershipMembers, consentForms]) {
        await tx.delete(table).where(eq(table.memberId, memberId));
      }
      if (!keepOffices) await tx.delete(memberOffices).where(eq(memberOffices.memberId, memberId));
      await tx
        .update(members)
        .set({
          birthDate: null,
          gender: null,
          email: null,
          phone: null,
          mobile: null,
          street: null,
          postalCode: null,
          city: null,
          iban: null,
          trainingProofOn: null,
          trainingProofUntil: null,
          accountUserId: null,
          idpSubject: null,
          idpUsername: null,
          idpInvitedAt: null,
          accountLinkedAt: null,
          reducedAt: new Date(),
          archivedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(members.id, memberId));
      return 'reduced';
    });
  }
}
