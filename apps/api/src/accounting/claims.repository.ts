import { Inject, Injectable } from '@nestjs/common';
import type { ApproveClaimBody, ClaimStatus, ClaimView } from '@vm-web/shared';
import { and, asc, desc, eq, inArray, isNotNull, isNull, lt, sql, type SQL } from 'drizzle-orm';
import { ProblemException } from '../common/problem-details/problem.exception';
import { DATABASE, type Database, type Tx } from '../db/database';
import { retryDeadlock } from '../db/db-errors';
import {
  accountingCategories as categories,
  accountingClaimItems as items,
  accountingClaims as claims,
  accountingDonationCertificates as certificates,
  accountingEntries as entries,
  accountingProjects as projects,
  accountingReceipts as receipts,
  ensembles,
  members,
} from '../db/schema';
import { lockAccounting, type AccountingSettingsRow } from './accounting-lock';
import type { AccountScope } from './accounting-scope';
import { UNDECIDED } from './claim-links';
import { claimSplits, type KnownCategories } from './claim-splits';
import { PostingRepository, type Booking } from './posting.repository';
import type { ReceiptInsert } from './receipts.repository';

export type ClaimInsert = typeof claims.$inferInsert;
export type ClaimItemInsert = typeof items.$inferInsert;

export interface ClaimListRow {
  id: string;
  title: string;
  status: ClaimStatus;
  amountCents: number;
  waived: boolean;
  submittedById: string | null;
  submittedBy: string;
  submittedAt: Date;
  ensembleId: string;
  ensembleName: string;
  project: string | null;
}

export interface ClaimDetailRow extends ClaimListRow {
  projectId: string | null;
  iban: string | null;
  rejectReason: string | null;
  decidedBy: string | null;
  decidedAt: Date | null;
  entryId: string | null;
}

export interface EntryClaim {
  id: string;
  submittedBy: string;
  certified: boolean;
}

export interface ClaimItemRow {
  id: string;
  text: string;
  spentOn: string;
  amountCents: number;
  km: number | null;
  rateCents: number | null;
  receiptId: string | null;
  fileName: string | null;
  mime: string | null;
  missingReason: string | null;
}

const status = sql<ClaimStatus>`case
  when ${claims.status} <> 'approved' or ${entries.status} = 'draft' then ${claims.status}
  when ${claims.waived} then 'donated'
  else 'paid'
end`;

export { status as claimStatus };

const listColumns = {
  id: claims.id,
  title: claims.title,
  status,
  amountCents: claims.amountCents,
  waived: claims.waived,
  submittedById: claims.submittedBy,
  submittedBy: claims.submittedByName,
  submittedAt: claims.submittedAt,
  ensembleId: claims.ensembleId,
  ensembleName: ensembles.name,
  project: projects.name,
};

const OF_VIEW: Record<ClaimView, SQL | undefined> = {
  open: eq(claims.status, 'submitted'),
  approved: and(eq(claims.status, 'approved'), eq(entries.status, 'draft')),
  all: undefined,
};

const inEnsembles = (scope: AccountScope): SQL | undefined => (scope === 'all' ? undefined : scope.length ? inArray(claims.ensembleId, [...scope]) : sql`false`);

@Injectable()
export class ClaimsRepository {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(PostingRepository) private readonly posting: PostingRepository,
  ) {}

  list(scope: AccountScope, view: ClaimView, limit: number, before?: string): Promise<ClaimListRow[]> {
    return this.select(and(inEnsembles(scope), OF_VIEW[view], before ? lt(claims.id, before) : undefined), limit);
  }

  listOf(userId: string, limit: number, before?: string): Promise<ClaimListRow[]> {
    return this.select(and(eq(claims.submittedBy, userId), before ? lt(claims.id, before) : undefined), limit);
  }

  async counts(scope: AccountScope): Promise<{ open: number; approved: number }> {
    const [row] = await this.db
      .select({ open: sql<string>`coalesce(sum(${OF_VIEW.open}), 0)`, approved: sql<string>`coalesce(sum(${OF_VIEW.approved}), 0)` })
      .from(claims)
      .leftJoin(entries, eq(entries.id, claims.entryId))
      .where(inEnsembles(scope));
    return { open: Number(row.open), approved: Number(row.approved) };
  }

  async find(claimId: string): Promise<{ claim: ClaimDetailRow; items: ClaimItemRow[] } | null> {
    const [claim] = await this.db
      .select({ ...listColumns, projectId: claims.projectId, iban: claims.iban, rejectReason: claims.rejectReason, decidedBy: claims.decidedByName, decidedAt: claims.decidedAt, entryId: claims.entryId })
      .from(claims)
      .innerJoin(ensembles, eq(ensembles.id, claims.ensembleId))
      .leftJoin(projects, eq(projects.id, claims.projectId))
      .leftJoin(entries, eq(entries.id, claims.entryId))
      .where(eq(claims.id, claimId));
    if (!claim) return null;
    const rows = await this.db
      .select({
        id: items.id,
        text: items.text,
        spentOn: items.spentOn,
        amountCents: items.amountCents,
        km: items.km,
        rateCents: items.rateCents,
        receiptId: items.receiptId,
        fileName: receipts.fileName,
        mime: receipts.mime,
        missingReason: items.missingReason,
      })
      .from(items)
      .leftJoin(receipts, eq(receipts.id, items.receiptId))
      .where(eq(items.claimId, claimId))
      .orderBy(asc(items.position));
    return { claim, items: rows };
  }

  async ofEntry(entryId: string): Promise<EntryClaim | null> {
    const [row] = await this.db
      .select({ id: claims.id, submittedBy: claims.submittedByName, certificateId: certificates.id })
      .from(claims)
      .leftJoin(certificates, and(eq(certificates.entryId, claims.entryId), isNull(certificates.voidedAt)))
      .where(eq(claims.entryId, entryId));
    return row ? { id: row.id, submittedBy: row.submittedBy, certified: !!row.certificateId } : null;
  }

  async ensembleOf(claimId: string): Promise<string | null> {
    const [row] = await this.db.select({ ensembleId: claims.ensembleId }).from(claims).where(eq(claims.id, claimId));
    return row?.ensembleId ?? null;
  }

  async profileIban(userId: string): Promise<string | null> {
    const [row] = await this.db.select({ iban: members.iban }).from(members).where(eq(members.accountUserId, userId));
    return row?.iban ?? null;
  }

  async lastIban(userId: string): Promise<string | null> {
    const [row] = await this.db
      .select({ iban: claims.iban })
      .from(claims)
      .where(and(eq(claims.submittedBy, userId), isNotNull(claims.iban)))
      .orderBy(desc(claims.id))
      .limit(1);
    return row?.iban ?? null;
  }

  async insert(claim: ClaimInsert, rows: ClaimItemInsert[], files: ReceiptInsert[]): Promise<void> {
    await this.db.transaction(async (tx) => {
      if (files.length) await tx.insert(receipts).values(files);
      await tx.insert(claims).values(claim);
      await tx.insert(items).values(rows);
    });
  }

  remove(claimId: string, userId: string): Promise<string[]> {
    return this.write(async (tx) => {
      const claim = await this.claim(tx, claimId);
      if (claim.submittedBy !== userId) throw ProblemException.notFound();
      if (claim.status === 'approved') throw ProblemException.conflict('claim-decided');
      const [certificate] = await tx.select({ id: certificates.id }).from(certificates).where(eq(certificates.claimId, claimId)).limit(1);
      if (certificate) throw ProblemException.conflict('claim-decided', 'The claim has a donation certificate');
      const files = await tx.select({ id: receipts.id, fileKey: receipts.fileKey }).from(items).innerJoin(receipts, eq(receipts.id, items.receiptId)).where(eq(items.claimId, claimId));
      const ids = files.map((file) => file.id);
      if (ids.length && (await this.posting.areLinked(tx, ids))) throw ProblemException.conflict('claim-decided', 'The receipts belong to a reversed entry');
      await tx.delete(claims).where(eq(claims.id, claimId));
      if (ids.length) await tx.delete(receipts).where(inArray(receipts.id, ids));
      return files.map((file) => file.fileKey);
    });
  }

  approve(claimId: string, body: ApproveClaimBody, statement: ReceiptInsert, booking: Booking): Promise<string> {
    return this.write(async (tx) => {
      const claim = await this.submitted(tx, claimId);
      const parts = await tx.select().from(items).where(eq(items.claimId, claimId)).orderBy(asc(items.position));
      const splits = claimSplits({ ...claim, items: parts }, body, await this.knownCategories(tx, body));
      await tx.insert(receipts).values(statement);
      const entryId = await this.posting.addClaimDraft(
        tx,
        {
          accountId: body.accountId,
          bookedOn: body.bookedOn,
          text: claim.title,
          contact: claim.submittedByName.slice(0, 150),
          splits,
          receiptIds: [...parts.flatMap((part) => part.receiptId ?? []), statement.id],
        },
        claim.ensembleId,
        booking,
      );
      await tx
        .update(claims)
        .set({ status: 'approved', entryId, statementReceiptId: statement.id, decidedByName: booking.actor.name, decidedAt: new Date() })
        .where(eq(claims.id, claimId));
      return entryId;
    });
  }

  reject(claimId: string, reason: string, booking: Booking): Promise<void> {
    return this.write(async (tx) => {
      await this.submitted(tx, claimId);
      await tx.update(claims).set({ status: 'rejected', iban: null, rejectReason: reason, decidedByName: booking.actor.name, decidedAt: new Date() }).where(eq(claims.id, claimId));
    });
  }

  withdrawDecision(claimId: string, booking: Booking): Promise<string[]> {
    return this.write(async (tx) => {
      const { entryId, statementReceiptId } = await this.claim(tx, claimId);
      if (!entryId || !statementReceiptId) throw ProblemException.conflict('claim-decided', 'The claim is not approved');
      await tx.update(claims).set(UNDECIDED).where(eq(claims.id, claimId));
      await this.posting.dropDraft(tx, entryId, booking);
      const [statement] = await tx.select({ fileKey: receipts.fileKey }).from(receipts).where(eq(receipts.id, statementReceiptId));
      await tx.delete(receipts).where(eq(receipts.id, statementReceiptId));
      return [statement.fileKey];
    });
  }

  clearIbans(before: (days: number) => Date): Promise<number> {
    return this.write(async (tx, { claimIbanDays }) => {
      const paid = tx.select({ id: entries.id }).from(entries).where(and(eq(entries.status, 'posted'), lt(entries.postedAt, before(claimIbanDays))));
      const [result] = await tx.update(claims).set({ iban: null }).where(and(eq(claims.status, 'approved'), isNotNull(claims.iban), inArray(claims.entryId, paid)));
      return result.affectedRows;
    });
  }

  private select(where: SQL | undefined, limit: number): Promise<ClaimListRow[]> {
    return this.db
      .select(listColumns)
      .from(claims)
      .innerJoin(ensembles, eq(ensembles.id, claims.ensembleId))
      .leftJoin(projects, eq(projects.id, claims.projectId))
      .leftJoin(entries, eq(entries.id, claims.entryId))
      .where(where)
      .orderBy(desc(claims.id))
      .limit(limit);
  }

  private async claim(tx: Tx, claimId: string) {
    const [claim] = await tx.select().from(claims).where(eq(claims.id, claimId));
    if (!claim) throw ProblemException.notFound();
    return claim;
  }

  private async submitted(tx: Tx, claimId: string) {
    const claim = await this.claim(tx, claimId);
    if (claim.status !== 'submitted') throw ProblemException.conflict('claim-decided');
    return claim;
  }

  private async knownCategories(tx: Tx, body: ApproveClaimBody): Promise<KnownCategories> {
    const ids = [...body.categories.map((choice) => choice.categoryId), ...(body.donationCategoryId ? [body.donationCategoryId] : [])];
    const rows = await tx.select().from(categories).where(inArray(categories.id, ids));
    return new Map(rows.map((row) => [row.id, row]));
  }

  private write<T>(work: (tx: Tx, settings: AccountingSettingsRow) => Promise<T>): Promise<T> {
    return retryDeadlock(() =>
      this.db.transaction(async (tx) => {
        return work(tx, await lockAccounting(tx));
      }),
    );
  }
}
