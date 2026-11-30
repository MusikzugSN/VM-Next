import { Inject, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { DATABASE, type Database } from '../db/database';
import { memberEnsembles, members } from '../db/schema';
import { activeAssignment } from './member-scope';

@Injectable()
export class MemberAccessRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async activeEnsembleIds(memberId: string, today: string): Promise<string[] | null> {
    const rows = await this.db
      .select({ ensembleId: memberEnsembles.ensembleId })
      .from(members)
      .leftJoin(memberEnsembles, and(eq(memberEnsembles.memberId, members.id), activeAssignment(today)))
      .where(eq(members.id, memberId));
    if (rows.length === 0) return null;
    return [...new Set(rows.flatMap((r) => (r.ensembleId ? [r.ensembleId] : [])))];
  }
}
