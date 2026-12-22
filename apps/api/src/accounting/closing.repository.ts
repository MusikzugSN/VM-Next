import { Inject, Injectable } from '@nestjs/common';
import { monthEnd, monthStart, nextMonth, type ClosingBlocker } from '@vm-web/shared';
import { and, asc, desc, eq, gte, inArray, lt, lte, min, sql } from 'drizzle-orm';
import { appendTo } from '../common/collections';
import { ProblemException } from '../common/problem-details/problem.exception';
import { DATABASE, type Database, type Tx } from '../db/database';
import { retryDeadlock } from '../db/db-errors';
import {
  accountingAccounts,
  accountingEntries as entries,
  accountingEntryReceipts as links,
  accountingMonthClosings as months,
  accountingReceipts as receipts,
  accountingSettings,
  accountingSplits as splits,
  accountingYearClosings as years,
} from '../db/schema';
import { lastClosedMonth, lockAccounting } from './accounting-lock';
import type { Actor } from './accounting-scope';
import { missesReceipt } from './entries.repository';
import { verifyChain, type ChainResult } from './entry-chain';

export interface MonthRef {
  year: number;
  month: number;
}

const inMonth = ({ year, month }: MonthRef) => and(gte(entries.bookedOn, monthStart(year, month)), lte(entries.bookedOn, monthEnd(year, month)));

@Injectable()
export class ClosingRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async firstMonth(db: Database | Tx = this.db): Promise<MonthRef | null> {
    const [{ first }] = await db.select({ first: min(accountingAccounts.openingOn) }).from(accountingAccounts);
    return first ? { year: Number(first.slice(0, 4)), month: Number(first.slice(5, 7)) } : null;
  }

  async nextToClose(db: Database | Tx = this.db): Promise<MonthRef | null> {
    const last = await lastClosedMonth(db);
    return last ? nextMonth(last) : this.firstMonth(db);
  }

  async closedMonths(year: number): Promise<number[]> {
    const rows = await this.db.select({ month: months.month }).from(months).where(eq(months.year, year));
    return rows.map((row) => row.month);
  }

  async entryCounts(year: number): Promise<Map<number, number>> {
    const month = sql<number>`month(${entries.bookedOn})`;
    const rows = await this.db
      .select({ month, count: sql<number>`count(*)` })
      .from(entries)
      .where(and(gte(entries.bookedOn, `${year}-01-01`), lte(entries.bookedOn, `${year}-12-31`)))
      .groupBy(month);
    return new Map(rows.map((row) => [row.month, row.count]));
  }

  async monthFigures(ref: MonthRef, db: Database | Tx = this.db): Promise<{ drafts: number; withoutReceipt: number }> {
    const [row] = await db
      .select({ drafts: sql<string>`coalesce(sum(${entries.status} = 'draft'), 0)`, withoutReceipt: sql<string>`coalesce(sum(${missesReceipt}), 0)` })
      .from(entries)
      .where(inMonth(ref));
    return { drafts: Number(row.drafts), withoutReceipt: Number(row.withoutReceipt) };
  }

  blockers(ref: MonthRef, next: MonthRef, drafts: number, today: string): ClosingBlocker[] {
    return [
      ...(ref.year === next.year && ref.month === next.month ? [] : (['earlier-month-open'] as const)),
      ...(monthEnd(ref.year, ref.month) < today ? [] : (['month-not-over'] as const)),
      ...(drafts ? (['drafts'] as const) : []),
    ];
  }

  async closedYears(): Promise<number[]> {
    const rows = await this.db.select({ year: years.year }).from(years).orderBy(desc(years.year));
    return rows.map((row) => row.year);
  }

  closeMonth(ref: MonthRef, today: string, actor: Actor): Promise<void> {
    return this.write(async (tx) => {
      const next = await this.nextToClose(tx);
      const blockers = next ? this.blockers(ref, next, (await this.monthFigures(ref, tx)).drafts, today) : (['earlier-month-open'] as const);
      if (blockers.length) throw closingBlocked(blockers);
      await tx.insert(months).values({ ...ref, closedByName: actor.name, closedAt: new Date() });
    });
  }

  closeYear(year: number, actor: Actor): Promise<void> {
    return this.write(async (tx) => {
      const [december] = await tx.select({ year: months.year }).from(months).where(and(eq(months.year, year), eq(months.month, 12)));
      if (!december) throw closingBlocked(['earlier-month-open']);
      const [done] = await tx.select({ year: years.year }).from(years).where(eq(years.year, year));
      if (done) throw ProblemException.conflict('period-closed', 'The year is closed already');
      const first = await this.firstMonth(tx);
      const [{ earlier }] = await tx.select({ earlier: sql<number>`count(*)` }).from(years).where(lt(years.year, year));
      if (first && earlier !== year - first.year) throw closingBlocked(['earlier-month-open']);
      await tx.insert(years).values({ year, closedByName: actor.name, closedAt: new Date() });
    });
  }

  verifyChain(): Promise<ChainResult> {
    return this.db.transaction(async (tx) => {
      const [settings] = await tx.select().from(accountingSettings).where(eq(accountingSettings.id, 1));
      const posted = await tx.select().from(entries).where(eq(entries.status, 'posted')).orderBy(asc(entries.chainIndex));
      const parts = new Map<string, (typeof splits.$inferSelect)[]>();
      const isPosted = inArray(splits.entryId, tx.select({ id: entries.id }).from(entries).where(eq(entries.status, 'posted')));
      for (const split of await tx.select().from(splits).where(isPosted).orderBy(asc(splits.entryId), asc(splits.position))) appendTo(parts, split.entryId, split);
      const hashes = new Map<string, string[]>();
      const sealed = await tx.select({ entryId: links.entryId, sha256: receipts.sha256 }).from(links).innerJoin(receipts, eq(receipts.id, links.receiptId)).where(eq(links.sealed, true));
      for (const link of sealed) appendTo(hashes, link.entryId, link.sha256);
      return verifyChain(
        posted.map((entry) => ({
          ...entry,
          chainIndex: entry.chainIndex as number,
          chainHash: entry.chainHash as string,
          number: entry.number as string,
          postedAt: entry.postedAt as Date,
          splits: parts.get(entry.id) ?? [],
          receiptHashes: hashes.get(entry.id) ?? [],
        })),
        settings,
      );
    });
  }

  private write<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
    return retryDeadlock(() =>
      this.db.transaction(async (tx) => {
        await lockAccounting(tx);
        return work(tx);
      }),
    );
  }
}

const closingBlocked = (blockers: readonly ClosingBlocker[]) =>
  new ProblemException(
    409,
    'closing-blocked',
    `Blocked by ${blockers.join(', ')}`,
    blockers.map((blocker) => ({ path: '/body/month', code: blocker.replace(/-/g, '_') })),
  );
