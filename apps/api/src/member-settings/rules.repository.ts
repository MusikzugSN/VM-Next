import { Inject, Injectable } from '@nestjs/common';
import type { RuleKind } from '@vm-web/shared';
import { asc, eq, inArray } from 'drizzle-orm';
import { DATABASE, type Database } from '../db/database';
import { isUniqueViolation } from '../db/db-errors';
import { rules } from '../db/schema';

export interface RuleRow {
  id: string;
  kind: RuleKind;
  key: string;
  validFrom: string;
  validTo: string | null;
  data: unknown;
}

export interface RulePlan {
  insert: RuleRow[];
  update: RuleRow[];
  remove: string[];
}

export type RuleChangeResult<E extends string> = { status: 'changed'; before: RuleRow[]; after: RuleRow[] } | { status: E | 'overlap' };

const columns = { id: rules.id, kind: rules.kind, key: rules.ruleKey, validFrom: rules.validFrom, validTo: rules.validTo, data: rules.data };

function toRow(row: { id: string; kind: string; key: string; validFrom: string; validTo: string | null; data: unknown }): RuleRow {
  return { ...row, kind: row.kind as RuleKind };
}

export function applyPlan(rows: readonly RuleRow[], plan: RulePlan): RuleRow[] {
  const updated = new Map(plan.update.map((r) => [r.id, r]));
  const removed = new Set(plan.remove);
  return [...rows.filter((r) => !removed.has(r.id)).map((r) => updated.get(r.id) ?? r), ...plan.insert];
}

@Injectable()
export class RulesRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async list(kinds: readonly RuleKind[]): Promise<RuleRow[]> {
    const rows = await this.db
      .select(columns)
      .from(rules)
      .where(inArray(rules.kind, [...kinds]))
      .orderBy(asc(rules.id));
    return rows.map(toRow);
  }

  async seedIfEmpty(kinds: readonly RuleKind[], seed: readonly RuleRow[], createdBy: string | null): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ id: rules.id })
        .from(rules)
        .where(inArray(rules.kind, [...kinds]))
        .limit(1)
        .for('update');
      if (existing || !seed.length) return;
      await tx.insert(rules).values(seed.map((r) => ({ id: r.id, kind: r.kind, ruleKey: r.key, validFrom: r.validFrom, validTo: r.validTo, data: r.data, createdBy })));
    });
  }

  async change<E extends string>(kinds: readonly RuleKind[], plan: (rows: RuleRow[]) => RulePlan | E, valid: (rows: RuleRow[]) => E | null, createdBy: string): Promise<RuleChangeResult<E>> {
    try {
      return await this.db.transaction(async (tx) => {
        const before = (
          await tx
            .select(columns)
            .from(rules)
            .where(inArray(rules.kind, [...kinds]))
            .orderBy(asc(rules.id))
            .for('update')
        ).map(toRow);
        const planned = plan(before);
        if (typeof planned === 'string') return { status: planned };
        const after = applyPlan(before, planned);
        const problem = valid(after);
        if (problem) return { status: problem };
        for (const id of planned.remove) await tx.delete(rules).where(eq(rules.id, id));
        for (const r of planned.update) await tx.update(rules).set({ validFrom: r.validFrom, validTo: r.validTo, data: r.data, updatedAt: new Date() }).where(eq(rules.id, r.id));
        if (planned.insert.length)
          await tx.insert(rules).values(planned.insert.map((r) => ({ id: r.id, kind: r.kind, ruleKey: r.key, validFrom: r.validFrom, validTo: r.validTo, data: r.data, createdBy })));
        return { status: 'changed', before, after };
      });
    } catch (error) {
      if (isUniqueViolation(error)) return { status: 'overlap' };
      throw error;
    }
  }
}
