import { Inject, Injectable } from '@nestjs/common';
import { entryProblems, isTaxableSphere, splitSum, type ACCOUNTING_LOG_ACTIONS, type CreateEntryBody, type EntrySplit, type ReverseEntryBody, type UpdateEntryBody } from '@vm-web/shared';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { MySqlColumn } from 'drizzle-orm/mysql-core';
import { uuidv7 } from '../common/ids/uuid-v7';
import { ProblemException } from '../common/problem-details/problem.exception';
import { DATABASE, type Database, type Tx } from '../db/database';
import { retryDeadlock } from '../db/db-errors';
import {
  accountingAccounts as accounts,
  accountingAreas,
  accountingCategories,
  accountingEntries as entries,
  accountingEntryReceipts as links,
  accountingLog,
  accountingProjects,
  accountingReceipts as receipts,
  accountingSettings,
  accountingSplits as splits,
} from '../db/schema';
import { replaceRows } from '../db/table-helpers';
import { assertPeriodOpen, closedThrough, lockAccounting, type AccountingSettingsRow } from './accounting-lock';
import type { Actor, MayBook } from './accounting-scope';
import { assertNotClaimEntry, assertNotClaimReceipt, detachClaim } from './claim-links';
import { chainHash } from './entry-chain';

type EntryRow = typeof entries.$inferSelect;
type SplitRow = typeof splits.$inferSelect;
type LogAction = (typeof ACCOUNTING_LOG_ACTIONS)[number];

export interface Booking {
  actor: Actor;
  today: string;
  mayBook: MayBook;
}

export interface ClaimDraft {
  accountId: string;
  bookedOn: string;
  text: string;
  contact: string;
  splits: readonly EntrySplit[];
  receiptIds: readonly string[];
}

const invalidDate = (code: string) => ProblemException.validation([{ path: '/body/bookedOn', code }]);

@Injectable()
export class PostingRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  create(body: CreateEntryBody, booking: Booking): Promise<string> {
    return this.write(async (tx) => {
      const counterAccountId = body.kind === 'transfer' ? body.counterAccountId : null;
      await this.assertBookable(tx, body.accountId, counterAccountId, body.bookedOn, booking);
      const amountCents = body.kind === 'transfer' ? -Math.abs(body.amountCents) : body.amountCents;
      return this.insertDraft(tx, { kind: body.kind, accountId: body.accountId, counterAccountId, bookedOn: body.bookedOn, amountCents, text: body.text }, booking.actor);
    });
  }

  createFromReceipt(receiptId: string, accountId: string, booking: Booking): Promise<string> {
    return this.write(async (tx) => {
      const [receipt] = await tx.select().from(receipts).where(eq(receipts.id, receiptId));
      if (!receipt) throw ProblemException.notFound();
      const [linked] = await tx.select({ id: links.entryId }).from(links).where(eq(links.receiptId, receiptId)).limit(1);
      if (linked) throw ProblemException.conflict('conflict', 'The receipt already belongs to an entry');
      await assertNotClaimReceipt(tx, receiptId);
      const bookedOn = await this.nearestOpenDay(tx, receipt.issuedOn ?? booking.today, accountId, booking.today);
      await this.assertBookable(tx, accountId, null, bookedOn, booking);
      const id = await this.insertDraft(
        tx,
        { kind: 'booking', accountId, bookedOn, amountCents: receipt.amountCents ? -receipt.amountCents : 0, text: (receipt.issuer ?? receipt.fileName).slice(0, 200), contact: receipt.issuer },
        booking.actor,
      );
      await tx.insert(links).values({ entryId: id, receiptId });
      await this.log(tx, id, 'receipt-linked', booking.actor);
      return id;
    });
  }

  update(entryId: string, body: UpdateEntryBody, booking: Booking): Promise<void> {
    return this.write(async (tx, settings) => {
      const entry = await this.draft(tx, entryId, booking);
      const transfer = entry.kind === 'transfer';
      const counterAccountId = transfer ? body.counterAccountId : null;
      await this.assertBookable(tx, body.accountId, counterAccountId, body.bookedOn, booking);
      await this.assertKnown(tx, body.splits);
      const amountCents = transfer ? -Math.abs(body.amountCents) : body.amountCents;
      if (amountCents !== entry.amountCents) await assertNotClaimEntry(tx, entryId);
      await tx
        .update(entries)
        .set({ accountId: body.accountId, counterAccountId, bookedOn: body.bookedOn, amountCents, text: body.text, contact: transfer ? null : body.contact || null })
        .where(eq(entries.id, entryId));
      const parts = transfer ? [] : body.splits;
      await replaceRows(tx, splits, eq(splits.entryId, entryId), parts.map((split, position) => ({ id: uuidv7(), entryId, position, ...split, vatRate: vatRateOf(split, settings.smallBusiness) })));
      await this.logUpdate(tx, entryId, booking.actor);
    });
  }

  remove(entryId: string, booking: Booking): Promise<void> {
    return this.write(async (tx) => {
      await assertNotClaimEntry(tx, entryId);
      await this.dropDraft(tx, entryId, booking);
    });
  }

  async addClaimDraft(tx: Tx, draft: ClaimDraft, ensembleId: string, booking: Booking): Promise<string> {
    const { splits: parts, receiptIds, ...values } = draft;
    await this.assertBookable(tx, draft.accountId, null, draft.bookedOn, booking);
    const [account] = await tx.select({ ensembleId: accounts.ensembleId }).from(accounts).where(eq(accounts.id, draft.accountId));
    if (account.ensembleId !== ensembleId) throw ProblemException.notFound('The account belongs to another ensemble');
    const entryId = await this.insertDraft(tx, { ...values, kind: 'booking', amountCents: splitSum(parts) }, booking.actor);
    await tx.insert(splits).values(parts.map((split, position) => ({ id: uuidv7(), entryId, position, ...split })));
    await tx.insert(links).values(receiptIds.map((receiptId) => ({ entryId, receiptId })));
    return entryId;
  }

  async areLinked(tx: Tx, receiptIds: readonly string[]): Promise<boolean> {
    const [link] = await tx.select({ id: links.entryId }).from(links).where(inArray(links.receiptId, [...receiptIds])).limit(1);
    return !!link;
  }

  async dropDraft(tx: Tx, entryId: string, booking: Booking): Promise<void> {
    await this.draft(tx, entryId, booking);
    await tx.delete(links).where(eq(links.entryId, entryId));
    await tx.delete(entries).where(eq(entries.id, entryId));
  }

  post(entryId: string, booking: Booking): Promise<void> {
    return this.write(async (tx, settings) => {
      const entry = await this.draft(tx, entryId, booking);
      await this.assertBookable(tx, entry.accountId, entry.counterAccountId, entry.bookedOn, booking);
      const parts = await this.splitsOf(tx, entryId);
      const problems = entryProblems({ ...entry, splits: parts });
      if (problems.length) throw new ProblemException(409, 'entry-incomplete', 'Entry is incomplete', problems.map((problem) => ({ path: `/entry/${problem}`, code: 'incomplete' })));
      await this.seal(tx, settings, entry, parts, booking.actor);
      await this.log(tx, entryId, 'posted', booking.actor);
    });
  }

  reverse(entryId: string, body: ReverseEntryBody, booking: Booking): Promise<string> {
    return this.write(async (tx, settings) => {
      const original = await this.entry(tx, entryId);
      if (original.status !== 'posted' || original.kind === 'reversal') throw ProblemException.conflict('conflict', 'Only posted entries can be reversed');
      const [existing] = await tx.select({ id: entries.id }).from(entries).where(eq(entries.reversesId, entryId));
      if (existing) throw ProblemException.conflict('entry-already-reversed');
      if (body.bookedOn < original.bookedOn) throw invalidDate('before_original');
      await this.assertBookable(tx, original.accountId, original.counterAccountId, body.bookedOn, booking);
      const id = await this.insertDraft(
        tx,
        {
          kind: 'reversal',
          accountId: original.accountId,
          counterAccountId: original.counterAccountId,
          bookedOn: body.bookedOn,
          amountCents: 0 - original.amountCents,
          text: body.reason,
          contact: original.contact,
          reversesId: entryId,
        },
        booking.actor,
      );
      const parts = (await this.splitsOf(tx, entryId)).map((split) => ({ ...split, id: uuidv7(), entryId: id, amountCents: -split.amountCents }));
      if (parts.length) await tx.insert(splits).values(parts);
      await this.seal(tx, settings, await this.entry(tx, id), parts, booking.actor);
      await this.log(tx, id, 'posted', booking.actor);
      await this.log(tx, entryId, 'reversed', booking.actor);
      await detachClaim(tx, entryId);
      return id;
    });
  }

  linkReceipt(entryId: string, receiptId: string, booking: Booking): Promise<void> {
    return this.write(async (tx) => {
      const entry = await this.entry(tx, entryId);
      await this.accountsOf(tx, entry.accountId, entry.counterAccountId, booking.mayBook);
      const [known] = await tx.select({ id: links.receiptId }).from(links).where(and(eq(links.entryId, entryId), eq(links.receiptId, receiptId)));
      if (known) return;
      await assertNotClaimReceipt(tx, receiptId);
      await tx.insert(links).values({ entryId, receiptId });
      await this.log(tx, entryId, 'receipt-linked', booking.actor);
    });
  }

  unlinkReceipt(entryId: string, receiptId: string, booking: Booking): Promise<void> {
    return this.write(async (tx) => {
      await this.draft(tx, entryId, booking);
      await assertNotClaimReceipt(tx, receiptId);
      await tx.delete(links).where(and(eq(links.entryId, entryId), eq(links.receiptId, receiptId)));
      await this.log(tx, entryId, 'receipt-unlinked', booking.actor);
    });
  }

  private write<T>(work: (tx: Tx, settings: AccountingSettingsRow) => Promise<T>): Promise<T> {
    return retryDeadlock(() => this.db.transaction(async (tx) => work(tx, await lockAccounting(tx))));
  }

  private async entry(tx: Tx, entryId: string): Promise<EntryRow> {
    const [entry] = await tx.select().from(entries).where(eq(entries.id, entryId));
    if (!entry) throw ProblemException.notFound();
    return entry;
  }

  private async draft(tx: Tx, entryId: string, booking: Booking): Promise<EntryRow> {
    const entry = await this.entry(tx, entryId);
    if (entry.status !== 'draft') throw ProblemException.conflict('entry-posted');
    await this.accountsOf(tx, entry.accountId, entry.counterAccountId, booking.mayBook);
    return entry;
  }

  private async accountsOf(tx: Tx, accountId: string, counterAccountId: string | null, mayBook: MayBook) {
    const ids = counterAccountId ? [accountId, counterAccountId] : [accountId];
    if (new Set(ids).size !== ids.length) throw ProblemException.validation([{ path: '/body/counterAccountId', code: 'same_account' }]);
    const rows = await tx.select().from(accounts).where(inArray(accounts.id, ids));
    if (rows.length !== ids.length) throw ProblemException.notFound('Unknown account');
    if (rows.some((account) => !mayBook(account.ensembleId))) throw ProblemException.forbidden();
    return rows;
  }

  private async assertBookable(tx: Tx, accountId: string, counterAccountId: string | null, bookedOn: string, booking: Booking): Promise<void> {
    const rows = await this.accountsOf(tx, accountId, counterAccountId, booking.mayBook);
    if (rows.some((account) => account.archivedAt)) throw ProblemException.conflict('conflict', 'Account is archived');
    if (bookedOn > booking.today) throw invalidDate('date_in_future');
    if (rows.some((account) => bookedOn < account.openingOn)) throw invalidDate('before_opening');
    await assertPeriodOpen(tx, bookedOn);
  }

  private async nearestOpenDay(tx: Tx, wanted: string, accountId: string, today: string): Promise<string> {
    const [account] = await tx.select({ openingOn: accounts.openingOn }).from(accounts).where(eq(accounts.id, accountId));
    const closed = await closedThrough(tx);
    const open = wanted <= today && wanted >= (account?.openingOn ?? '') && (!closed || wanted > closed);
    return open ? wanted : today;
  }

  private async assertKnown(tx: Tx, parts: readonly EntrySplit[]): Promise<void> {
    await this.assertIds(tx, accountingCategories.id, parts.map((split) => split.categoryId));
    await this.assertIds(tx, accountingAreas.id, parts.map((split) => split.areaId));
    await this.assertIds(tx, accountingProjects.id, parts.map((split) => split.projectId));
  }

  private async assertIds(tx: Tx, column: MySqlColumn, given: readonly (string | null)[]): Promise<void> {
    const ids = [...new Set(given.filter((id): id is string => !!id))];
    if (!ids.length) return;
    const [{ count }] = await tx.select({ count: sql<number>`count(*)` }).from(column.table).where(inArray(column, ids));
    if (count !== ids.length) throw ProblemException.notFound('Unknown category, area or project');
  }

  private splitsOf(tx: Tx, entryId: string): Promise<SplitRow[]> {
    return tx.select().from(splits).where(eq(splits.entryId, entryId)).orderBy(asc(splits.position));
  }

  private async insertDraft(tx: Tx, values: Omit<typeof entries.$inferInsert, 'id' | 'createdByName'>, actor: Actor): Promise<string> {
    const id = uuidv7();
    await tx.insert(entries).values({ ...values, id, createdBy: actor.id, createdByName: actor.name });
    await this.log(tx, id, 'created', actor);
    return id;
  }

  private async seal(tx: Tx, settings: AccountingSettingsRow, entry: EntryRow, parts: readonly SplitRow[], actor: Actor): Promise<void> {
    const year = entry.bookedOn.slice(0, 4);
    const [account] = await tx.select({ prefix: accounts.numberPrefix }).from(accounts).where(eq(accounts.id, entry.accountId));
    const [{ last }] = await tx
      .select({ last: sql<number>`coalesce(max(${entries.numberSeq}), 0)` })
      .from(entries)
      .where(and(eq(entries.accountId, entry.accountId), sql`year(${entries.bookedOn}) = ${Number(year)}`));
    const numberSeq = last + 1;
    const number = `${account.prefix}${year}-${String(numberSeq).padStart(4, '0')}`;
    await tx.update(links).set({ sealed: true }).where(eq(links.entryId, entry.id));
    const hashes = await tx.select({ sha256: receipts.sha256 }).from(links).innerJoin(receipts, eq(receipts.id, links.receiptId)).where(eq(links.entryId, entry.id));
    const posted = { status: 'posted' as const, number, numberSeq, postedAt: new Date(), postedByName: actor.name, chainIndex: settings.chainLength + 1 };
    const hash = chainHash(settings.chainHash, { ...entry, ...posted, splits: parts, receiptHashes: hashes.map((row) => row.sha256) });
    await tx.update(entries).set({ ...posted, chainHash: hash }).where(eq(entries.id, entry.id));
    await tx.update(accountingSettings).set({ chainLength: posted.chainIndex, chainHash: hash }).where(eq(accountingSettings.id, 1));
  }

  private async log(tx: Tx, entryId: string, action: LogAction, actor: Actor): Promise<void> {
    await tx.insert(accountingLog).values({ id: uuidv7(), entryId, action, userId: actor.id, userName: actor.name });
  }

  private async logUpdate(tx: Tx, entryId: string, actor: Actor): Promise<void> {
    const [updated] = await tx
      .update(accountingLog)
      .set({ createdAt: new Date() })
      .where(and(eq(accountingLog.entryId, entryId), eq(accountingLog.userId, actor.id), eq(accountingLog.action, 'updated')));
    if (!updated.affectedRows) await this.log(tx, entryId, 'updated', actor);
  }
}

const vatRateOf = (split: EntrySplit, smallBusiness: boolean): number => (!smallBusiness && split.sphere && isTaxableSphere(split.sphere) ? split.vatRate : 0);
