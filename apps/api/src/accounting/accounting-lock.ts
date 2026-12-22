import { monthEnd } from '@vm-web/shared';
import { desc, eq } from 'drizzle-orm';
import { ProblemException } from '../common/problem-details/problem.exception';
import type { Database, Tx } from '../db/database';
import { accountingMonthClosings, accountingSettings } from '../db/schema';

export type AccountingSettingsRow = typeof accountingSettings.$inferSelect;

export async function lockAccounting(tx: Tx): Promise<AccountingSettingsRow> {
  const [settings] = await tx.select().from(accountingSettings).where(eq(accountingSettings.id, 1)).for('update');
  return settings;
}

export async function lastClosedMonth(db: Database | Tx): Promise<{ year: number; month: number } | null> {
  const [last] = await db
    .select({ year: accountingMonthClosings.year, month: accountingMonthClosings.month })
    .from(accountingMonthClosings)
    .orderBy(desc(accountingMonthClosings.year), desc(accountingMonthClosings.month))
    .limit(1);
  return last ?? null;
}

export async function closedThrough(db: Database | Tx): Promise<string | null> {
  const last = await lastClosedMonth(db);
  return last && monthEnd(last.year, last.month);
}

export async function assertPeriodOpen(db: Database | Tx, ...dates: string[]): Promise<void> {
  const closed = await closedThrough(db);
  if (closed && dates.some((date) => date <= closed)) throw ProblemException.conflict('period-closed', `Closed through ${closed}`);
}
