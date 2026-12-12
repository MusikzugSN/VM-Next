import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, inArray, isNull, lt, sql } from 'drizzle-orm';
import { DATABASE, type Database } from '../db/database';
import { applications, ensembles, type ApplicationData } from '../db/schema';

export type ApplicationRow = typeof applications.$inferSelect;

const OPEN = ['unconfirmed', 'confirmed', 'accepting'];
const DECIDABLE = ['unconfirmed', 'confirmed'];
const RESUME_AFTER_MS = 5 * 60_000;
const DONE = ['accepted', 'rejected'];

@Injectable()
export class ApplicationsRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async create(input: { id: string; firstName: string; lastName: string; email: string; data: ApplicationData; consentVersions: Record<string, string>; statuteValidFrom: string | null; tokenHash: string }): Promise<void> {
    await this.db.insert(applications).values(input);
  }

  async byId(id: string): Promise<ApplicationRow | undefined> {
    const [row] = await this.db.select().from(applications).where(eq(applications.id, id));
    return row;
  }

  list(state: 'open' | 'done') {
    return this.db
      .select()
      .from(applications)
      .where(inArray(applications.state, state === 'open' ? OPEN : DONE))
      .orderBy(desc(applications.createdAt))
      .limit(500);
  }

  async countOpen(): Promise<number> {
    const [row] = await this.db.select({ count: sql<number>`count(*)` }).from(applications).where(inArray(applications.state, OPEN));
    return Number(row?.count ?? 0);
  }

  async confirm(tokenHash: string): Promise<'confirmed' | 'already-confirmed' | 'not-found'> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx.select().from(applications).where(eq(applications.tokenHash, tokenHash)).for('update');
      if (!row || row.state === 'rejected') return 'not-found';
      if (row.state !== 'unconfirmed') return 'already-confirmed';
      await tx.update(applications).set({ state: 'confirmed', confirmedAt: new Date() }).where(eq(applications.id, row.id));
      return 'confirmed';
    });
  }

  async setToken(id: string, tokenHash: string): Promise<boolean> {
    const [result] = await this.db.update(applications).set({ tokenHash, createdAt: new Date() }).where(and(eq(applications.id, id), eq(applications.state, 'unconfirmed')));
    return result.affectedRows > 0;
  }

  async claim(id: string): Promise<{ memberId: string | null } | null> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx.select().from(applications).where(eq(applications.id, id)).for('update');
      if (!row) return null;
      const stale = row.state === 'accepting' && (!row.decidedAt || row.decidedAt.getTime() < Date.now() - RESUME_AFTER_MS);
      if (row.state !== 'confirmed' && !stale) return null;
      await tx.update(applications).set({ state: 'accepting', decidedAt: new Date() }).where(eq(applications.id, id));
      return { memberId: row.state === 'accepting' ? row.memberId : null };
    });
  }

  async setMember(id: string, memberId: string): Promise<void> {
    await this.db.update(applications).set({ memberId }).where(and(eq(applications.id, id), eq(applications.state, 'accepting')));
  }

  async release(id: string): Promise<void> {
    await this.db.update(applications).set({ state: 'confirmed', decidedAt: null }).where(and(eq(applications.id, id), eq(applications.state, 'accepting'), isNull(applications.memberId)));
  }

  async pause(id: string): Promise<void> {
    await this.db.update(applications).set({ decidedAt: null }).where(and(eq(applications.id, id), eq(applications.state, 'accepting')));
  }

  async accepted(id: string, memberId: string, by: { id: string; name: string }): Promise<void> {
    await this.db
      .update(applications)
      .set({ state: 'accepted', memberId, decidedAt: new Date(), decidedBy: by.id, decidedByName: by.name })
      .where(and(eq(applications.id, id), eq(applications.state, 'accepting')));
  }

  async reject(id: string, reason: string, by: { id: string; name: string }): Promise<ApplicationRow | null> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx.select().from(applications).where(eq(applications.id, id)).for('update');
      if (!row || !DECIDABLE.includes(row.state)) return null;
      await tx.update(applications).set({ state: 'rejected', reason, decidedAt: new Date(), decidedBy: by.id, decidedByName: by.name }).where(eq(applications.id, id));
      return row;
    });
  }

  async deleteUnconfirmed(before: Date): Promise<number> {
    const [result] = await this.db.delete(applications).where(and(eq(applications.state, 'unconfirmed'), lt(applications.createdAt, before)));
    return result.affectedRows;
  }

  ensembleNames(ids: readonly string[] | 'all') {
    return this.db
      .select({ id: ensembles.id, name: ensembles.name })
      .from(ensembles)
      .where(and(isNull(ensembles.archivedAt), ids === 'all' ? undefined : ids.length ? inArray(ensembles.id, [...ids]) : sql`false`))
      .orderBy(asc(ensembles.name));
  }
}
