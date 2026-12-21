import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, isNull } from 'drizzle-orm';
import { uuidv7 } from '../common/ids/uuid-v7';
import { DATABASE, type Database } from '../db/database';
import { criminalRecordNotes, memberOffices, memberQualifications, qualificationTypes } from '../db/schema';

export type QualificationRow = typeof memberQualifications.$inferSelect;
export type OfficeRow = typeof memberOffices.$inferSelect;

@Injectable()
export class MemberAchievementsRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  qualifications(memberId: string) {
    return this.db
      .select({ qualification: memberQualifications, type: qualificationTypes })
      .from(memberQualifications)
      .innerJoin(qualificationTypes, eq(qualificationTypes.id, memberQualifications.typeId))
      .where(eq(memberQualifications.memberId, memberId))
      .orderBy(desc(memberQualifications.acquiredOn));
  }

  activeTypes() {
    return this.db.select().from(qualificationTypes).where(isNull(qualificationTypes.archivedAt)).orderBy(asc(qualificationTypes.category), asc(qualificationTypes.name));
  }

  async addQualification(memberId: string, input: { typeId: string; acquiredOn: string; validUntil: string | null }): Promise<'added' | 'unknown-type'> {
    const [type] = await this.db.select({ id: qualificationTypes.id }).from(qualificationTypes).where(and(eq(qualificationTypes.id, input.typeId), isNull(qualificationTypes.archivedAt)));
    if (!type) return 'unknown-type';
    await this.db.insert(memberQualifications).values({ id: uuidv7(), memberId, ...input });
    return 'added';
  }

  updateQualification(memberId: string, id: string, input: { acquiredOn: string; validUntil: string | null }): Promise<QualificationRow | null> {
    return this.db.transaction(async (tx) => {
      const [before] = await tx
        .select()
        .from(memberQualifications)
        .where(and(eq(memberQualifications.id, id), eq(memberQualifications.memberId, memberId)))
        .for('update');
      if (!before) return null;
      await tx.update(memberQualifications).set(input).where(eq(memberQualifications.id, id));
      return before;
    });
  }

  removeQualification(memberId: string, id: string): Promise<QualificationRow | null> {
    return this.db.transaction(async (tx) => {
      const [before] = await tx
        .select()
        .from(memberQualifications)
        .where(and(eq(memberQualifications.id, id), eq(memberQualifications.memberId, memberId)))
        .for('update');
      if (!before) return null;
      await tx.delete(memberQualifications).where(eq(memberQualifications.id, id));
      return before;
    });
  }

  async typeName(id: string): Promise<string> {
    const [row] = await this.db.select({ name: qualificationTypes.name }).from(qualificationTypes).where(eq(qualificationTypes.id, id));
    return row?.name ?? id;
  }

  criminalRecordNotes(memberId: string) {
    return this.db.select().from(criminalRecordNotes).where(eq(criminalRecordNotes.memberId, memberId)).orderBy(desc(criminalRecordNotes.inspectedOn), desc(criminalRecordNotes.createdAt));
  }

  async addCriminalRecordNote(memberId: string, input: { inspectedOn: string; inspectedBy: string; issuedOn: string; resubmitOn: string; recordedBy: string; recordedByName: string }): Promise<void> {
    await this.db.insert(criminalRecordNotes).values({ id: uuidv7(), memberId, ...input });
  }

  offices(memberId: string) {
    return this.db.select().from(memberOffices).where(eq(memberOffices.memberId, memberId)).orderBy(desc(memberOffices.validFrom));
  }

  async officeNames(): Promise<string[]> {
    return (await this.db.selectDistinct({ name: memberOffices.name }).from(memberOffices).orderBy(asc(memberOffices.name))).map((r) => r.name);
  }

  async addOffice(memberId: string, input: { name: string; validFrom: string; validTo: string | null }): Promise<void> {
    await this.db.insert(memberOffices).values({ id: uuidv7(), memberId, ...input });
  }

  endOffice(memberId: string, id: string, validTo: string): Promise<OfficeRow | 'not-found' | 'invalid-date'> {
    return this.db.transaction(async (tx) => {
      const [before] = await tx
        .select()
        .from(memberOffices)
        .where(and(eq(memberOffices.id, id), eq(memberOffices.memberId, memberId)))
        .for('update');
      if (!before) return 'not-found';
      if (validTo < before.validFrom) return 'invalid-date';
      await tx.update(memberOffices).set({ validTo }).where(eq(memberOffices.id, id));
      return before;
    });
  }

  removeOffice(memberId: string, id: string): Promise<OfficeRow | null> {
    return this.db.transaction(async (tx) => {
      const [before] = await tx
        .select()
        .from(memberOffices)
        .where(and(eq(memberOffices.id, id), eq(memberOffices.memberId, memberId)))
        .for('update');
      if (!before) return null;
      await tx.delete(memberOffices).where(eq(memberOffices.id, id));
      return before;
    });
  }
}
