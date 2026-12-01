import { Inject, Injectable } from '@nestjs/common';
import { CHANGE_FIELDS, type ChangeValues } from '@vm-web/shared';
import { and, desc, eq, inArray, lte, type SQL } from 'drizzle-orm';
import { uuidv7 } from '../common/ids/uuid-v7';
import { DATABASE, type Database } from '../db/database';
import { changeRequests, members } from '../db/schema';

export type ChangeRequestRow = typeof changeRequests.$inferSelect;
export type Decision = { kind: 'apply'; today: string } | { kind: 'reject'; reason: string };
export type DecideResult = { status: 'applied' | 'scheduled' | 'rejected'; row: ChangeRequestRow; before: ChangeValues } | { status: 'not-found' } | { status: 'not-open' };

const OPEN_STATES = ['open', 'scheduled'];
const DONE_STATES = ['applied', 'rejected', 'withdrawn'];

export function currentValues(member: typeof members.$inferSelect, fields: readonly string[]): ChangeValues {
  return Object.fromEntries(CHANGE_FIELDS.filter((f) => fields.includes(f)).map((f) => [f, member[f]])) as ChangeValues;
}

@Injectable()
export class ChangeRequestsRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async create(input: { memberId: string; changes: ChangeValues; previous: ChangeValues; validFrom: string; message: string | null; createdBy: string }): Promise<string> {
    const id = uuidv7();
    await this.db.insert(changeRequests).values({ id, ...input });
    return id;
  }

  forMember(memberId: string) {
    return this.list(eq(changeRequests.memberId, memberId));
  }

  async byId(id: string) {
    const [row] = await this.list(eq(changeRequests.id, id));
    return row;
  }

  inbox(visible: SQL, state: 'open' | 'done') {
    return this.list(and(visible, inArray(changeRequests.state, state === 'open' ? OPEN_STATES : DONE_STATES)));
  }

  private list(where: SQL | undefined) {
    return this.db
      .select({ request: changeRequests, firstName: members.firstName, lastName: members.lastName })
      .from(changeRequests)
      .innerJoin(members, eq(members.id, changeRequests.memberId))
      .where(where)
      .orderBy(desc(changeRequests.createdAt))
      .limit(500);
  }

  withdraw(memberId: string, id: string): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .select()
        .from(changeRequests)
        .where(and(eq(changeRequests.id, id), eq(changeRequests.memberId, memberId)))
        .for('update');
      if (!row || !OPEN_STATES.includes(row.state)) return false;
      await tx.update(changeRequests).set({ state: 'withdrawn', decidedAt: new Date() }).where(eq(changeRequests.id, id));
      return true;
    });
  }

  decide(id: string, decision: Decision, by: { userId: string | null; name: string }): Promise<DecideResult> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx.select().from(changeRequests).where(eq(changeRequests.id, id)).for('update');
      if (!row) return { status: 'not-found' };
      const [member] = await tx.select().from(members).where(eq(members.id, row.memberId)).for('update');
      if (!member) return { status: 'not-found' };
      const before = currentValues(member, Object.keys(row.changes));
      const decided = { decidedBy: by.userId, decidedByName: by.name, decidedAt: new Date() };
      if (decision.kind === 'reject') {
        if (row.state !== 'open' && row.state !== 'scheduled') return { status: 'not-open' };
        await tx.update(changeRequests).set({ state: 'rejected', reason: decision.reason, ...decided }).where(eq(changeRequests.id, id));
        return { status: 'rejected', row, before };
      }
      if (row.state !== 'open' && row.state !== 'scheduled') return { status: 'not-open' };
      if (row.validFrom > decision.today) {
        await tx.update(changeRequests).set({ state: 'scheduled', ...decided }).where(eq(changeRequests.id, id));
        return { status: 'scheduled', row, before };
      }
      await tx
        .update(members)
        .set({ ...row.changes, updatedAt: new Date() })
        .where(eq(members.id, row.memberId));
      await tx.update(changeRequests).set({ state: 'applied', ...(row.state === 'scheduled' ? {} : decided) }).where(eq(changeRequests.id, id));
      return { status: 'applied', row, before };
    });
  }

  async scheduledDue(today: string): Promise<string[]> {
    const rows = await this.db
      .select({ id: changeRequests.id })
      .from(changeRequests)
      .where(and(eq(changeRequests.state, 'scheduled'), lte(changeRequests.validFrom, today)));
    return rows.map((r) => r.id);
  }
}
