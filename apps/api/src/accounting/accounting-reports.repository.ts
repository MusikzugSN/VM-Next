import { Inject, Injectable } from '@nestjs/common';
import { and, eq, sql } from 'drizzle-orm';
import { DATABASE, type Database } from '../db/database';
import { accountingCategories as categories, accountingEntries as entries, accountingSplits as splits } from '../db/schema';
import type { ReportFigure } from './report-engine';
import { onAccounts, type VisibleAccounts } from './entries.repository';

@Injectable()
export class AccountingReportsRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async figures(visible: VisibleAccounts): Promise<ReportFigure[]> {
    const year = sql<number>`year(${entries.bookedOn})`;
    const assigned = await this.db
      .select({
        year,
        category: categories.name,
        direction: categories.direction,
        sphere: splits.sphere,
        areaId: splits.areaId,
        projectId: splits.projectId,
        positive: sql<number>`${splits.amountCents} > 0`,
        cents: sql<string>`sum(${splits.amountCents})`,
      })
      .from(splits)
      .innerJoin(entries, eq(entries.id, splits.entryId))
      .leftJoin(categories, eq(categories.id, splits.categoryId))
      .where(onAccounts(visible))
      .groupBy(year, categories.name, categories.direction, splits.sphere, splits.areaId, splits.projectId, sql`${splits.amountCents} > 0`);

    const sums = this.db.select({ entryId: splits.entryId, cents: sql<string>`sum(${splits.amountCents})`.as('split_cents') }).from(splits).groupBy(splits.entryId).as('split_sums');
    const rest = sql`(${entries.amountCents} - coalesce(${sums.cents}, 0))`;
    const unassigned = await this.db
      .select({ year, positive: sql<number>`${rest} > 0`, cents: sql<string>`sum(${rest})` })
      .from(entries)
      .leftJoin(sums, eq(sums.entryId, entries.id))
      .where(and(onAccounts(visible), sql`${entries.counterAccountId} is null`, sql`${rest} <> 0`))
      .groupBy(year, sql`${rest} > 0`);

    const direction = (positive: number) => (positive ? ('income' as const) : ('expense' as const));
    return [
      ...assigned.map(({ positive, ...row }) => ({ ...row, direction: row.direction ?? direction(positive), cents: Number(row.cents) })),
      ...unassigned.map((row) => ({ year: row.year, category: null, direction: direction(row.positive), sphere: null, areaId: null, projectId: null, cents: Number(row.cents) })),
    ];
  }
}
