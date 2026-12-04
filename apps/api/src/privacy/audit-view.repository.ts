import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, gte, lt, sql, type SQL } from 'drizzle-orm';
import type { CursorKey } from '../common/pagination/cursor';
import { DATABASE, type Database } from '../db/database';
import { auditEntries, members, users } from '../db/schema';

export interface AuditFilter {
  memberId?: string;
  userId?: string;
  kind?: string;
  from?: Date;
  toExclusive?: Date;
}

@Injectable()
export class AuditViewRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  entries(filter: AuditFilter, cursor: CursorKey | undefined, limit: number) {
    return this.db
      .select({ entry: auditEntries, firstName: members.firstName, lastName: members.lastName })
      .from(auditEntries)
      .leftJoin(members, eq(members.id, auditEntries.memberId))
      .where(
        and(
          this.condition(filter),
          cursor ? sql`(${auditEntries.at}, ${auditEntries.id}) < (${new Date(String(cursor[0]))}, ${cursor[1]})` : undefined,
        ),
      )
      .orderBy(desc(auditEntries.at), desc(auditEntries.id))
      .limit(limit + 1);
  }

  users() {
    return this.db
      .selectDistinct({ id: users.id, name: users.name })
      .from(auditEntries)
      .innerJoin(users, eq(users.id, auditEntries.userId))
      .orderBy(asc(users.name));
  }

  async prune(before: Date): Promise<number> {
    const [result] = await this.db.delete(auditEntries).where(lt(auditEntries.at, before));
    return result.affectedRows;
  }

  private condition(filter: AuditFilter): SQL | undefined {
    return and(
      filter.memberId ? eq(auditEntries.memberId, filter.memberId) : undefined,
      filter.userId ? eq(auditEntries.userId, filter.userId) : undefined,
      filter.kind ? eq(auditEntries.kind, filter.kind) : undefined,
      filter.from ? gte(auditEntries.at, filter.from) : undefined,
      filter.toExclusive ? lt(auditEntries.at, filter.toExclusive) : undefined,
    );
  }
}
