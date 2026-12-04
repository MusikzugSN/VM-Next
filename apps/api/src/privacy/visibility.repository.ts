import { Inject, Injectable } from '@nestjs/common';
import { and, eq, type SQL } from 'drizzle-orm';
import { DATABASE, type Database } from '../db/database';
import { members } from '../db/schema';

@Injectable()
export class VisibilityRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async matches(memberId: string, condition: SQL): Promise<boolean> {
    const [row] = await this.db
      .select({ id: members.id })
      .from(members)
      .where(and(eq(members.id, memberId), condition));
    return !!row;
  }
}
