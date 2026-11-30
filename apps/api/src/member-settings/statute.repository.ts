import { Inject, Injectable } from '@nestjs/common';
import { asc, eq } from 'drizzle-orm';
import { statuteContentSchema, type StatuteContent } from '@vm-web/shared';
import { DATABASE, type Database, type Tx } from '../db/database';
import { isUniqueViolation } from '../db/db-errors';
import { statuteVersions } from '../db/schema';

export interface StatuteVersionRow {
  id: string;
  validFrom: string;
  note: string | null;
  content: StatuteContent;
}

export interface StatuteVersionUpdate {
  validFrom: string;
  note: string | null;
  content: StatuteContent;
}

export type SaveResult = { status: 'saved'; before: StatuteVersionRow } | { status: 'not-found' | 'not-planned' | 'date-taken' };
export type DiscardResult = { status: 'discarded'; before: StatuteVersionRow } | { status: 'not-found' | 'not-planned' };

const columns = { id: statuteVersions.id, validFrom: statuteVersions.validFrom, note: statuteVersions.note, content: statuteVersions.content };

function toRow(row: { id: string; validFrom: string; note: string | null; content: unknown }): StatuteVersionRow {
  return { ...row, content: statuteContentSchema.parse(row.content) };
}

@Injectable()
export class StatuteRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async list(): Promise<StatuteVersionRow[]> {
    const rows = await this.db.select(columns).from(statuteVersions).orderBy(asc(statuteVersions.validFrom));
    return rows.map(toRow);
  }

  async create(
    input: { id: string; validFrom: string; note: string | null; createdBy: string },
    contentFrom: (existing: readonly StatuteVersionRow[]) => StatuteContent,
  ): Promise<'created' | 'date-taken'> {
    try {
      return await this.db.transaction(async (tx) => {
        const existing = (await tx.select(columns).from(statuteVersions).orderBy(asc(statuteVersions.validFrom)).for('update')).map(toRow);
        if (existing.some((v) => v.validFrom === input.validFrom)) return 'date-taken';
        await tx.insert(statuteVersions).values({ ...input, content: contentFrom(existing) });
        return 'created';
      });
    } catch (error) {
      if (isUniqueViolation(error)) return 'date-taken';
      throw error;
    }
  }

  async savePlanned(id: string, today: string, update: StatuteVersionUpdate): Promise<SaveResult> {
    try {
      return await this.db.transaction(async (tx) => {
        const locked = await this.lockPlanned(tx, id, today);
        if ('status' in locked) return locked;
        await tx
          .update(statuteVersions)
          .set({ validFrom: update.validFrom, note: update.note, content: update.content, updatedAt: new Date() })
          .where(eq(statuteVersions.id, id));
        return { status: 'saved', before: locked.row };
      });
    } catch (error) {
      if (isUniqueViolation(error)) return { status: 'date-taken' };
      throw error;
    }
  }

  async discardPlanned(id: string, today: string): Promise<DiscardResult> {
    return this.db.transaction(async (tx) => {
      const locked = await this.lockPlanned(tx, id, today);
      if ('status' in locked) return locked;
      await tx.delete(statuteVersions).where(eq(statuteVersions.id, id));
      return { status: 'discarded', before: locked.row };
    });
  }

  private async lockPlanned(tx: Tx, id: string, today: string): Promise<{ row: StatuteVersionRow } | { status: 'not-found' | 'not-planned' }> {
    const [row] = await tx.select(columns).from(statuteVersions).where(eq(statuteVersions.id, id)).for('update');
    if (!row) return { status: 'not-found' };
    if (row.validFrom <= today) return { status: 'not-planned' };
    return { row: toRow(row) };
  }
}
