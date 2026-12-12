import { Inject, Injectable } from '@nestjs/common';
import { asc, eq } from 'drizzle-orm';
import { alias } from 'drizzle-orm/mysql-core';
import { DATABASE, type Database } from '../db/database';
import { memberRelations, members } from '../db/schema';

const guardian = alias(members, 'guardian');

@Injectable()
export class PrivacyRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async member(memberId: string) {
    const [row] = await this.db.select().from(members).where(eq(members.id, memberId));
    return row;
  }

  async guardianNames(memberId: string): Promise<string[]> {
    const rows = await this.db
      .select({ firstName: memberRelations.firstName, lastName: memberRelations.lastName, memberFirstName: guardian.firstName, memberLastName: guardian.lastName })
      .from(memberRelations)
      .leftJoin(guardian, eq(guardian.id, memberRelations.guardianMemberId))
      .where(eq(memberRelations.memberId, memberId))
      .orderBy(asc(memberRelations.createdAt));
    return rows.map((r) => `${r.memberFirstName ?? r.firstName ?? ''} ${r.memberLastName ?? r.lastName ?? ''}`.trim());
  }
}
