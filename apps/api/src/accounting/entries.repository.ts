import { Inject, Injectable } from '@nestjs/common';
import { parseEuro, type AccountingReportQuery, type EntryFilter, type EntryKind, type Sphere } from '@vm-web/shared';
import { and, asc, desc, eq, gte, inArray, like, lte, ne, or, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/mysql-core';
import { appendTo } from '../common/collections';
import type { CursorKey } from '../common/pagination/cursor';
import { likePattern } from '../common/sql';
import { DATABASE, type Database } from '../db/database';
import {
  accountingAccounts as accounts,
  accountingAreas,
  accountingCategories,
  accountingEntries as entries,
  accountingEntryReceipts,
  accountingLog,
  accountingProjects,
  accountingReceipts,
  accountingSplits as splits,
} from '../db/schema';

const counter = alias(accounts, 'counter_accounts');
const reversed = alias(entries, 'reversed_entries');

export interface EntryListRow {
  id: string;
  kind: EntryKind;
  status: 'draft' | 'posted';
  number: string | null;
  bookedOn: string;
  text: string;
  contact: string | null;
  amountCents: number;
  accountId: string;
  accountName: string;
  counterId: string | null;
  counterName: string | null;
  reversesNumber: string | null;
  receiptCount: number;
}

export interface SplitRow {
  entryId: string;
  amountCents: number;
  category: string | null;
  sphere: Sphere | null;
  vatRate: number;
  area: string | null;
  project: string | null;
}

export type VisibleAccounts = 'all' | readonly string[];

export const onAccounts = (visible: VisibleAccounts): SQL | undefined => {
  if (visible === 'all') return undefined;
  if (!visible.length) return sql`false`;
  return or(inArray(entries.accountId, [...visible]), inArray(entries.counterAccountId, [...visible]));
};

export const missesReceipt = sql`(${entries.kind} = 'booking'
  and not exists (select 1 from ${accountingEntryReceipts} er where er.entry_id = ${entries.id})
  and not exists (select 1 from ${entries} rev where rev.reverses_id = ${entries.id}))`;

const listColumns = {
  id: entries.id,
  kind: entries.kind,
  status: entries.status,
  number: entries.number,
  bookedOn: entries.bookedOn,
  text: entries.text,
  contact: entries.contact,
  amountCents: entries.amountCents,
  accountId: entries.accountId,
  accountName: accounts.name,
  counterId: entries.counterAccountId,
  counterName: counter.name,
  reversesNumber: reversed.number,
  receiptCount: sql<number>`(select count(*) from ${accountingEntryReceipts} er where er.entry_id = ${entries.id})`,
};

@Injectable()
export class EntriesRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  list(visible: VisibleAccounts, filter: EntryFilter & { sort: 'newest' | 'oldest'; limit: number }, cursor?: CursorKey): Promise<EntryListRow[]> {
    const newest = filter.sort === 'newest';
    const after = cursor && (newest ? sql`(${entries.bookedOn}, ${entries.id}) < (${cursor[0]}, ${cursor[1]})` : sql`(${entries.bookedOn}, ${entries.id}) > (${cursor[0]}, ${cursor[1]})`);
    const order = newest ? desc : asc;
    return this.db
      .select(listColumns)
      .from(entries)
      .innerJoin(accounts, eq(accounts.id, entries.accountId))
      .leftJoin(counter, eq(counter.id, entries.counterAccountId))
      .leftJoin(reversed, eq(reversed.id, entries.reversesId))
      .where(and(onAccounts(visible), this.matching(filter), after))
      .orderBy(order(entries.bookedOn), order(entries.id))
      .limit(filter.limit + 1);
  }

  async total(visible: VisibleAccounts, filter: EntryFilter): Promise<{ count: number; sumCents: number }> {
    const [row] = await this.db
      .select({ count: sql<number>`count(*)`, sum: sql<string>`coalesce(sum(if(${entries.counterAccountId} is null, ${entries.amountCents}, 0)), 0)` })
      .from(entries)
      .where(and(onAccounts(visible), this.matching(filter)));
    return { count: row.count, sumCents: Number(row.sum) };
  }

  async counts(visible: VisibleAccounts): Promise<{ drafts: number; withoutReceipt: number }> {
    const [row] = await this.db
      .select({ drafts: sql<string>`coalesce(sum(${entries.status} = 'draft'), 0)`, withoutReceipt: sql<string>`coalesce(sum(${missesReceipt}), 0)` })
      .from(entries)
      .where(onAccounts(visible));
    return { drafts: Number(row.drafts), withoutReceipt: Number(row.withoutReceipt) };
  }

  async splitsOf(entryIds: readonly string[]): Promise<Map<string, SplitRow[]>> {
    const byEntry = new Map<string, SplitRow[]>();
    if (!entryIds.length) return byEntry;
    const rows = await this.db
      .select({ entryId: splits.entryId, amountCents: splits.amountCents, category: accountingCategories.name, sphere: splits.sphere, vatRate: splits.vatRate, area: accountingAreas.name, project: accountingProjects.name })
      .from(splits)
      .leftJoin(accountingCategories, eq(accountingCategories.id, splits.categoryId))
      .leftJoin(accountingAreas, eq(accountingAreas.id, splits.areaId))
      .leftJoin(accountingProjects, eq(accountingProjects.id, splits.projectId))
      .where(inArray(splits.entryId, [...entryIds]))
      .orderBy(asc(splits.entryId), asc(splits.position));
    for (const row of rows) appendTo(byEntry, row.entryId, row);
    return byEntry;
  }

  async find(visible: VisibleAccounts, entryId: string) {
    const [entry] = await this.db
      .select()
      .from(entries)
      .where(and(eq(entries.id, entryId), onAccounts(visible)));
    if (!entry) return null;
    const [parts, log, links, original, reversal] = await Promise.all([
      this.db.select().from(splits).where(eq(splits.entryId, entryId)).orderBy(asc(splits.position)),
      this.db.select({ action: accountingLog.action, by: accountingLog.userName, at: accountingLog.createdAt }).from(accountingLog).where(eq(accountingLog.entryId, entryId)).orderBy(asc(accountingLog.id)),
      this.db.select({ receiptId: accountingEntryReceipts.receiptId, sealed: accountingEntryReceipts.sealed }).from(accountingEntryReceipts).where(eq(accountingEntryReceipts.entryId, entryId)),
      entry.reversesId ? this.db.select({ id: entries.id, number: entries.number }).from(entries).where(eq(entries.id, entry.reversesId)) : [],
      this.db.select({ id: entries.id, number: entries.number }).from(entries).where(eq(entries.reversesId, entryId)),
    ]);
    return { entry, splits: parts, log, links, reverses: original[0] ?? null, reversedBy: reversal[0] ?? null };
  }

  async ensembleOf(entryId: string): Promise<string | null> {
    const [row] = await this.db.select({ id: accounts.ensembleId }).from(entries).innerJoin(accounts, eq(accounts.id, entries.accountId)).where(eq(entries.id, entryId));
    return row?.id ?? null;
  }

  async contacts(visible: VisibleAccounts): Promise<string[]> {
    const rows = await this.db
      .select({ contact: entries.contact })
      .from(entries)
      .where(and(onAccounts(visible), ne(sql`coalesce(${entries.contact}, '')`, '')))
      .groupBy(entries.contact)
      .orderBy(desc(sql`max(${entries.bookedOn})`))
      .limit(200);
    return rows.map((row) => row.contact as string).sort((a, b) => a.localeCompare(b, 'de'));
  }

  journal(visible: VisibleAccounts, query: AccountingReportQuery): Promise<EntryListRow[]> {
    return this.db
      .select(listColumns)
      .from(entries)
      .innerJoin(accounts, eq(accounts.id, entries.accountId))
      .leftJoin(counter, eq(counter.id, entries.counterAccountId))
      .leftJoin(reversed, eq(reversed.id, entries.reversesId))
      .where(and(onAccounts(visible), eq(entries.status, 'posted'), gte(entries.bookedOn, `${query.year}-01-01`), lte(entries.bookedOn, `${query.year}-12-31`)))
      .orderBy(asc(entries.bookedOn), asc(entries.chainIndex));
  }

  async receiptNamesOf(entryIds: readonly string[]): Promise<Map<string, string[]>> {
    const byEntry = new Map<string, string[]>();
    if (!entryIds.length) return byEntry;
    const rows = await this.db
      .select({ entryId: accountingEntryReceipts.entryId, fileName: accountingReceipts.fileName })
      .from(accountingEntryReceipts)
      .innerJoin(accountingReceipts, eq(accountingReceipts.id, accountingEntryReceipts.receiptId))
      .where(inArray(accountingEntryReceipts.entryId, [...entryIds]))
      .orderBy(asc(accountingReceipts.fileName));
    for (const row of rows) appendTo(byEntry, row.entryId, row.fileName);
    return byEntry;
  }

  private matching(filter: EntryFilter): SQL | undefined {
    return and(
      filter.accountId ? onAccounts([filter.accountId]) : undefined,
      filter.from ? gte(entries.bookedOn, filter.from) : undefined,
      filter.to ? lte(entries.bookedOn, filter.to) : undefined,
      filter.view === 'drafts' ? eq(entries.status, 'draft') : undefined,
      filter.view === 'without-receipt' ? missesReceipt : undefined,
      filter.q ? this.searching(filter.q) : undefined,
    );
  }

  private searching(q: string): SQL | undefined {
    const cents = parseEuro(q);
    const pattern = likePattern(q);
    return or(like(entries.text, pattern), like(entries.number, pattern), like(entries.contact, pattern), cents === null ? undefined : inArray(entries.amountCents, [cents, -cents]));
  }
}
