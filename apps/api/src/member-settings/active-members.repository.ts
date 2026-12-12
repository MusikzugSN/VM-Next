import { Inject, Injectable } from '@nestjs/common';
import { EXITED_STATUS_KEY } from '@vm-web/shared';
import { sql } from 'drizzle-orm';
import { DATABASE, type Database } from '../db/database';
import { members } from '../db/schema';

@Injectable()
export class ActiveMembersRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async notExitedIds(today: string): Promise<Set<string>> {
    const status = sql<string | null>`(select h.status_key from member_status_history h where h.member_id = members.id and h.valid_from <= ${today} order by h.valid_from desc limit 1)`;
    const rows = await this.db
      .select({ id: members.id })
      .from(members)
      .where(sql`(${status} is null or ${status} <> ${EXITED_STATUS_KEY})`);
    return new Set(rows.map((r) => r.id));
  }
}
