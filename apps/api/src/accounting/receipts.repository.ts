import { Inject, Injectable } from '@nestjs/common';
import type { ReceiptView } from '@vm-web/shared';
import { and, desc, eq, inArray, isNotNull, like, or, sql, type SQL } from 'drizzle-orm';
import { appendTo } from '../common/collections';
import type { CursorKey } from '../common/pagination/cursor';
import { likePattern } from '../common/sql';
import { ProblemException } from '../common/problem-details/problem.exception';
import { DATABASE, type Database } from '../db/database';
import { retryDeadlock } from '../db/db-errors';
import { accountingAuditBalances, accountingClaimItems, accountingClaims, accountingDonationCertificates, accountingEntries as entries, accountingEntryReceipts as links, accountingReceipts as receipts, ensembles } from '../db/schema';
import { lockAccounting } from './accounting-lock';
import { onAccounts, type VisibleAccounts } from './entries.repository';

export interface ReceiptScope {
  userId: string;
  accounts: VisibleAccounts;
  ensembleIds: 'all' | readonly string[];
}

export type ReceiptInsert = typeof receipts.$inferInsert;

export interface ReceiptListRow {
  id: string;
  kind: 'upload' | 'own';
  fileName: string;
  mime: string;
  sizeBytes: number;
  format: 'zugferd' | 'xrechnung' | null;
  ensembleId: string;
  ensembleName: string;
  uploadedBy: string | null;
  uploadedByName: string;
  createdAt: Date;
  issuer: string | null;
  issuedOn: string | null;
  amountCents: number | null;
  claimId: string | null;
  used: boolean;
}

export interface LinkedEntry {
  receiptId: string;
  id: string;
  number: string | null;
  bookedOn: string;
  text: string;
}

const usedAsProof = sql`exists (select 1 from ${accountingAuditBalances} ab where ab.receipt_id = ${receipts.id})`;
const claimId = sql<string | null>`coalesce(
  (select ci.claim_id from ${accountingClaimItems} ci where ci.receipt_id = ${receipts.id}),
  (select c.id from ${accountingClaims} c where c.statement_receipt_id = ${receipts.id}),
  (select dc.claim_id from ${accountingDonationCertificates} dc where dc.receipt_id = ${receipts.id})
)`;
const linked = sql`exists (select 1 from ${links} er where er.receipt_id = ${receipts.id})`;
const open = sql`(not ${linked} and not ${usedAsProof} and ${claimId} is null)`;

@Injectable()
export class ReceiptsRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  list(scope: ReceiptScope, filter: { view: ReceiptView; q?: string; limit: number }, cursor?: CursorKey): Promise<ReceiptListRow[]> {
    const after = cursor && sql`${receipts.id} < ${cursor[0]}`;
    return this.select(and(this.visible(scope), this.matching(filter), after), filter.limit + 1);
  }

  byIds(scope: ReceiptScope, ids: readonly string[]): Promise<ReceiptListRow[]> {
    return ids.length ? this.select(and(this.visible(scope), inArray(receipts.id, [...ids])), ids.length) : Promise.resolve([]);
  }

  async openCount(scope: ReceiptScope): Promise<number> {
    const [row] = await this.db.select({ count: sql<number>`count(*)` }).from(receipts).where(and(this.visible(scope), open));
    return row.count;
  }

  async entriesOf(receiptIds: readonly string[], visible: VisibleAccounts): Promise<Map<string, LinkedEntry[]>> {
    const byReceipt = new Map<string, LinkedEntry[]>();
    if (!receiptIds.length) return byReceipt;
    const rows = await this.db
      .select({ receiptId: links.receiptId, id: entries.id, number: entries.number, bookedOn: entries.bookedOn, text: entries.text })
      .from(links)
      .innerJoin(entries, eq(entries.id, links.entryId))
      .where(and(inArray(links.receiptId, [...receiptIds]), onAccounts(visible)))
      .orderBy(entries.bookedOn, entries.id);
    for (const row of rows) appendTo(byReceipt, row.receiptId, row);
    return byReceipt;
  }

  async file(scope: ReceiptScope, receiptId: string): Promise<{ fileKey: string; fileName: string; mime: string } | null> {
    const [row] = await this.db
      .select({ fileKey: receipts.fileKey, fileName: receipts.fileName, mime: receipts.mime })
      .from(receipts)
      .where(and(eq(receipts.id, receiptId), this.visible(scope)));
    return row ?? null;
  }

  filesOfYear(year: number): Promise<{ fileKey: string; fileName: string; number: string }[]> {
    return this.db
      .select({ fileKey: receipts.fileKey, fileName: receipts.fileName, number: sql<string>`${entries.number}` })
      .from(links)
      .innerJoin(receipts, eq(receipts.id, links.receiptId))
      .innerJoin(entries, eq(entries.id, links.entryId))
      .where(and(isNotNull(entries.number), sql`year(${entries.bookedOn}) = ${year}`))
      .orderBy(entries.number, receipts.fileName);
  }

  proofsOfYear(year: number): Promise<{ fileKey: string; fileName: string }[]> {
    return this.db
      .select({ fileKey: receipts.fileKey, fileName: receipts.fileName })
      .from(accountingAuditBalances)
      .innerJoin(receipts, eq(receipts.id, accountingAuditBalances.receiptId))
      .where(eq(accountingAuditBalances.year, year))
      .orderBy(receipts.fileName);
  }

  async insert(rows: ReceiptInsert[]): Promise<void> {
    await this.db.insert(receipts).values(rows);
  }

  removeUnused(receiptId: string): Promise<string> {
    return retryDeadlock(() =>
      this.db.transaction(async (tx) => {
        await lockAccounting(tx);
        const [row] = await tx.select({ fileKey: receipts.fileKey, open: sql<number>`${open}` }).from(receipts).where(eq(receipts.id, receiptId));
        if (!row) throw ProblemException.notFound();
        if (!row.open) throw ProblemException.conflict('in-use', 'The receipt belongs to an entry, a claim or a cash audit');
        await tx.delete(receipts).where(eq(receipts.id, receiptId));
        return row.fileKey;
      }),
    );
  }

  private async select(where: SQL | undefined, limit: number): Promise<ReceiptListRow[]> {
    const rows = await this.db
      .select({
        id: receipts.id,
        kind: receipts.kind,
        fileName: receipts.fileName,
        mime: receipts.mime,
        sizeBytes: receipts.sizeBytes,
        format: receipts.format,
        ensembleId: receipts.ensembleId,
        ensembleName: ensembles.name,
        uploadedBy: receipts.uploadedBy,
        uploadedByName: receipts.uploadedByName,
        createdAt: receipts.createdAt,
        issuer: receipts.issuer,
        issuedOn: receipts.issuedOn,
        amountCents: receipts.amountCents,
        claimId,
        open: sql<number>`${open}`,
      })
      .from(receipts)
      .innerJoin(ensembles, eq(ensembles.id, receipts.ensembleId))
      .where(where)
      .orderBy(desc(receipts.id))
      .limit(limit);
    return rows.map(({ open: unused, ...row }) => ({ ...row, used: !unused }));
  }

  private visible(scope: ReceiptScope): SQL | undefined {
    if (scope.ensembleIds === 'all') return undefined;
    return or(
      eq(receipts.uploadedBy, scope.userId),
      inArray(
        receipts.id,
        this.db
          .select({ id: accountingDonationCertificates.receiptId })
          .from(accountingDonationCertificates)
          .innerJoin(accountingClaims, eq(accountingClaims.id, accountingDonationCertificates.claimId))
          .where(eq(accountingClaims.submittedBy, scope.userId)),
      ),
      scope.ensembleIds.length ? inArray(receipts.ensembleId, [...scope.ensembleIds]) : undefined,
      inArray(receipts.id, this.db.select({ id: links.receiptId }).from(links).innerJoin(entries, eq(entries.id, links.entryId)).where(onAccounts(scope.accounts))),
    );
  }

  private matching(filter: { view: ReceiptView; q?: string }): SQL | undefined {
    const pattern = filter.q && likePattern(filter.q);
    return and(
      filter.view === 'open' ? open : undefined,
      filter.view === 'linked' ? linked : undefined,
      filter.view === 'e-invoice' ? isNotNull(receipts.format) : undefined,
      filter.view === 'own' ? eq(receipts.kind, 'own') : undefined,
      pattern ? or(like(receipts.fileName, pattern), like(receipts.issuer, pattern)) : undefined,
    );
  }
}
