import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, sql, type SQL } from 'drizzle-orm';
import { DATABASE, type Database } from '../db/database';
import { criminalRecordNotes, memberQualifications, members, memberStatusHistory, qualificationTypes } from '../db/schema';
import type { ReportMember, StatusRow } from './report-engine';

@Injectable()
export class ReportsRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async members(visible: SQL): Promise<ReportMember[]> {
    const rows = await this.db
      .select({ id: members.id, firstName: members.firstName, lastName: members.lastName, birthDate: members.birthDate, gender: members.gender, entryDate: members.entryDate })
      .from(members)
      .where(visible);
    const statuses = await this.db
      .select({ memberId: memberStatusHistory.memberId, statusKey: memberStatusHistory.statusKey, validFrom: memberStatusHistory.validFrom, validTo: memberStatusHistory.validTo, exitReasonKey: memberStatusHistory.exitReasonKey })
      .from(memberStatusHistory)
      .innerJoin(members, eq(members.id, memberStatusHistory.memberId))
      .where(visible);
    const byMember = new Map<string, StatusRow[]>();
    for (const { memberId, ...row } of statuses) byMember.set(memberId, [...(byMember.get(memberId) ?? []), row]);
    return rows.map((row) => ({ ...row, statuses: byMember.get(row.id) ?? [] }));
  }

  qualifications(visible: SQL) {
    return this.db
      .select({
        memberId: members.id,
        firstName: members.firstName,
        lastName: members.lastName,
        typeId: memberQualifications.typeId,
        typeName: qualificationTypes.name,
        acquiredOn: memberQualifications.acquiredOn,
        validUntil: memberQualifications.validUntil,
        reminderMonths: qualificationTypes.reminderMonths,
      })
      .from(memberQualifications)
      .innerJoin(members, eq(members.id, memberQualifications.memberId))
      .innerJoin(qualificationTypes, eq(qualificationTypes.id, memberQualifications.typeId))
      .where(visible)
      .orderBy(asc(members.lastName), asc(members.firstName), asc(qualificationTypes.name));
  }

  criminalRecords(visible: SQL) {
    return this.db
      .select({ memberId: members.id, firstName: members.firstName, lastName: members.lastName, inspectedOn: criminalRecordNotes.inspectedOn, resubmitOn: criminalRecordNotes.resubmitOn })
      .from(criminalRecordNotes)
      .innerJoin(members, eq(members.id, criminalRecordNotes.memberId))
      .where(and(visible, sql`not exists (select 1 from criminal_record_notes n2 where n2.member_id = ${criminalRecordNotes.memberId} and n2.inspected_on > ${criminalRecordNotes.inspectedOn})`))
      .orderBy(asc(members.lastName), asc(members.firstName));
  }
}
