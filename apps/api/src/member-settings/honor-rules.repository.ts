import { Inject, Injectable } from '@nestjs/common';
import { honorRulesContentSchema, type HonorRulesContent } from '@vm-web/shared';
import { asc, eq } from 'drizzle-orm';
import { DATABASE, type Database, type Tx } from '../db/database';
import { isUniqueViolation } from '../db/db-errors';
import { honorRuleVersions } from '../db/schema';

export interface HonorRuleVersionRow {
  id: string;
  validFrom: string;
  note: string | null;
  content: HonorRulesContent;
}

export type ContentChange = (content: HonorRulesContent) => HonorRulesContent | 'not-found';
export type ChangeResult = { status: 'changed'; before: HonorRulesContent; validFrom: string } | { status: 'not-found' | 'not-planned' | 'rule-not-found' | 'invalid' };

const columns = { id: honorRuleVersions.id, validFrom: honorRuleVersions.validFrom, note: honorRuleVersions.note, content: honorRuleVersions.content };

function toRow(row: { id: string; validFrom: string; note: string | null; content: unknown }): HonorRuleVersionRow {
  return { ...row, content: honorRulesContentSchema.parse(row.content) };
}

@Injectable()
export class HonorRulesRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async list(): Promise<HonorRuleVersionRow[]> {
    return (await this.db.select(columns).from(honorRuleVersions).orderBy(asc(honorRuleVersions.validFrom))).map(toRow);
  }

  async create(input: { id: string; validFrom: string; note: string | null; createdBy: string }, contentFrom: (existing: readonly HonorRuleVersionRow[]) => HonorRulesContent): Promise<'created' | 'date-taken'> {
    try {
      return await this.db.transaction(async (tx) => {
        const existing = (await tx.select(columns).from(honorRuleVersions).orderBy(asc(honorRuleVersions.validFrom)).for('update')).map(toRow);
        if (existing.some((v) => v.validFrom === input.validFrom)) return 'date-taken';
        await tx.insert(honorRuleVersions).values({ ...input, content: contentFrom(existing) });
        return 'created';
      });
    } catch (error) {
      if (isUniqueViolation(error)) return 'date-taken';
      throw error;
    }
  }

  changePlanned(id: string, today: string, change: ContentChange): Promise<ChangeResult> {
    return this.db.transaction(async (tx) => {
      const locked = await this.lockPlanned(tx, id, today);
      if ('status' in locked) return locked;
      const next = change(locked.row.content);
      if (next === 'not-found') return { status: 'rule-not-found' };
      const parsed = honorRulesContentSchema.safeParse(next);
      if (!parsed.success) return { status: 'invalid' };
      await tx.update(honorRuleVersions).set({ content: parsed.data, updatedAt: new Date() }).where(eq(honorRuleVersions.id, id));
      return { status: 'changed', before: locked.row.content, validFrom: locked.row.validFrom };
    });
  }

  discardPlanned(id: string, today: string): Promise<{ status: 'discarded'; validFrom: string } | { status: 'not-found' | 'not-planned' }> {
    return this.db.transaction(async (tx) => {
      const locked = await this.lockPlanned(tx, id, today);
      if ('status' in locked) return locked;
      await tx.delete(honorRuleVersions).where(eq(honorRuleVersions.id, id));
      return { status: 'discarded', validFrom: locked.row.validFrom };
    });
  }

  private async lockPlanned(tx: Tx, id: string, today: string): Promise<{ row: HonorRuleVersionRow } | { status: 'not-found' | 'not-planned' }> {
    const [row] = await tx.select(columns).from(honorRuleVersions).where(eq(honorRuleVersions.id, id)).for('update');
    if (!row) return { status: 'not-found' };
    if (row.validFrom <= today) return { status: 'not-planned' };
    return { row: toRow(row) };
  }
}
