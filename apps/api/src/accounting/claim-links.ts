import { eq, or, sql } from 'drizzle-orm';
import { ProblemException } from '../common/problem-details/problem.exception';
import type { Tx } from '../db/database';
import { accountingClaimItems as items, accountingClaims as claims } from '../db/schema';

export async function assertNotClaimEntry(tx: Tx, entryId: string): Promise<void> {
  const [claim] = await tx.select({ id: claims.id }).from(claims).where(eq(claims.entryId, entryId));
  if (claim) throw ProblemException.conflict('entry-of-claim');
}

export async function assertNotClaimReceipt(tx: Tx, receiptId: string): Promise<void> {
  const [claim] = await tx
    .select({ id: claims.id })
    .from(claims)
    .where(or(eq(claims.statementReceiptId, receiptId), sql`exists (select 1 from ${items} ci where ci.claim_id = ${claims.id} and ci.receipt_id = ${receiptId})`))
    .limit(1);
  if (claim) throw ProblemException.conflict('receipt-of-claim');
}

export const UNDECIDED = { status: 'submitted' as const, entryId: null, statementReceiptId: null, decidedByName: null, decidedAt: null };

export async function detachClaim(tx: Tx, entryId: string): Promise<void> {
  await tx.update(claims).set(UNDECIDED).where(eq(claims.entryId, entryId));
}
