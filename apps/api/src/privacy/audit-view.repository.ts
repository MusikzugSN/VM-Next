import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, gte, lt, ne, notExists, or, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/mysql-core';
import type { CursorKey } from '../common/pagination/cursor';
import { DATABASE, type Database } from '../db/database';
import { auditEntries, members, users } from '../db/schema';

const READ_GROUP_GAP_MINUTES = 5;
const newer = alias(auditEntries, 'newer');
const earlier = alias(auditEntries, 'earlier');
const sibling = alias(auditEntries, 'sibling');

type Entries = typeof auditEntries | typeof newer | typeof earlier;

function sameReader(a: Entries, b: Entries): SQL | undefined {
  return and(eq(a.kind, 'read'), sql`${a.userId} <=> ${b.userId}`, sql`${a.memberId} <=> ${b.memberId}`, eq(a.userName, b.userName));
}

export interface AuditFilter {
  memberId?: string;
  userId?: string;
  kind?: string;
  withoutReads?: boolean;
  from?: Date;
  toExclusive?: Date;
}

@Injectable()
export class AuditViewRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  entries(filter: AuditFilter, cursor: CursorKey | undefined, limit: number, options: { groupReads: boolean }) {
    return this.db
      .select({ entry: auditEntries, firstName: members.firstName, lastName: members.lastName, validFrom: this.statusStart() })
      .from(auditEntries)
      .leftJoin(members, eq(members.id, auditEntries.memberId))
      .where(
        and(
          this.condition(filter),
          options.groupReads ? or(ne(auditEntries.kind, 'read'), this.isLastOfReadGroup(auditEntries, filter)) : undefined,
          cursor ? sql`(${auditEntries.at}, ${auditEntries.id}) < (${new Date(String(cursor[0]))}, ${cursor[1]})` : undefined,
        ),
      )
      .orderBy(desc(auditEntries.at), desc(auditEntries.id))
      .limit(limit + 1);
  }

  async readGroup(last: typeof auditEntries.$inferSelect, filter: AuditFilter) {
    const startOfGroup = this.db
      .select({ at: earlier.at })
      .from(earlier)
      .where(
        and(
          eq(earlier.kind, 'read'),
          sql`${earlier.userId} <=> ${last.userId}`,
          sql`${earlier.memberId} <=> ${last.memberId}`,
          eq(earlier.userName, last.userName),
          lt(earlier.at, last.at),
          this.isLastOfReadGroup(earlier, filter),
        ),
      )
      .orderBy(desc(earlier.at))
      .limit(1);
    const [previousGroup] = await startOfGroup;
    return this.db
      .select({ block: auditEntries.block, count: sql<number>`count(*)`.mapWith(Number), from: sql`min(${auditEntries.at})`.mapWith(auditEntries.at) })
      .from(auditEntries)
      .where(
        and(
          eq(auditEntries.kind, 'read'),
          sql`${auditEntries.userId} <=> ${last.userId}`,
          sql`${auditEntries.memberId} <=> ${last.memberId}`,
          eq(auditEntries.userName, last.userName),
          sql`${auditEntries.at} <= ${last.at}`,
          previousGroup ? sql`${auditEntries.at} > ${previousGroup.at}` : undefined,
          filter.from ? gte(auditEntries.at, filter.from) : undefined,
        ),
      )
      .groupBy(auditEntries.block)
      .orderBy(sql`min(${auditEntries.at})`, asc(auditEntries.block));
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

  private isLastOfReadGroup(entry: typeof auditEntries | typeof earlier, filter: AuditFilter): SQL {
    return notExists(
      this.db
        .select({ one: sql`1` })
        .from(newer)
        .where(
          and(
            sameReader(newer, entry),
            sql`${newer.at} <= ${entry.at} + interval ${sql.raw(String(READ_GROUP_GAP_MINUTES))} minute`,
            sql`(${newer.at} > ${entry.at} or (${newer.at} = ${entry.at} and ${newer.id} > ${entry.id}))`,
            filter.toExclusive ? lt(newer.at, filter.toExclusive) : undefined,
          ),
        ),
    );
  }

  private statusStart(): SQL<string | null> {
    const start = this.db
      .select({ value: sql`max(${sibling.newValue})` })
      .from(sibling)
      .where(and(eq(sibling.memberId, auditEntries.memberId), eq(sibling.at, auditEntries.at), eq(sibling.block, auditEntries.block), sql`${sibling.field} = if(${auditEntries.field} = 'status.status', 'status.validFrom', 'exit.exitDate')`));
    return sql<string | null>`case when ${auditEntries.field} in ('status.status', 'exit.status') then (${start}) end`;
  }

  private condition(filter: AuditFilter): SQL | undefined {
    return and(
      filter.memberId ? eq(auditEntries.memberId, filter.memberId) : undefined,
      filter.userId ? eq(auditEntries.userId, filter.userId) : undefined,
      filter.kind ? eq(auditEntries.kind, filter.kind) : undefined,
      filter.withoutReads ? ne(auditEntries.kind, 'read') : undefined,
      filter.from ? gte(auditEntries.at, filter.from) : undefined,
      filter.toExclusive ? lt(auditEntries.at, filter.toExclusive) : undefined,
    );
  }
}
