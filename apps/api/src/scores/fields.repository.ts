import { Inject, Injectable } from '@nestjs/common';
import type { CreateFieldBody, CustomFieldType, UpdateFieldBody } from '@vm-web/shared';
import { and, asc, count, eq, ne, sql } from 'drizzle-orm';
import { pruneValues, type FieldDef } from '../common/custom-fields';
import { uuidv7 } from '../common/ids/uuid-v7';
import { DATABASE, type Database, type Tx } from '../db/database';
import { retryDeadlock } from '../db/db-errors';
import { FIELD_ENTITY, fieldDefinitions, fieldOptions, scoreFieldValues } from '../db/schema';
import { assertPermutation, nextPosition, replaceRows } from '../db/table-helpers';
import { lockImports } from './import-lock';

const SCORE_FIELD = eq(fieldDefinitions.entity, FIELD_ENTITY.score);

export type FieldUpdateResult = 'updated' | 'not-found' | 'name-taken';

@Injectable()
export class FieldsRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async list(db: Database | Tx = this.db): Promise<FieldDef[]> {
    const defs = await db.select().from(fieldDefinitions).where(SCORE_FIELD).orderBy(asc(fieldDefinitions.position), asc(fieldDefinitions.name));
    const options = await db
      .select({ id: fieldOptions.id, fieldId: fieldOptions.fieldId, label: fieldOptions.label })
      .from(fieldOptions)
      .innerJoin(fieldDefinitions, eq(fieldDefinitions.id, fieldOptions.fieldId))
      .where(SCORE_FIELD)
      .orderBy(asc(fieldOptions.position));
    return defs.map((d) => ({
      id: d.id,
      name: d.name,
      type: d.type as CustomFieldType,
      required: d.required,
      position: d.position,
      options: options.filter((o) => o.fieldId === d.id).map((o) => ({ id: o.id, label: o.label })),
    }));
  }

  async nameTaken(name: string, exceptId?: string, db: Database | Tx = this.db): Promise<boolean> {
    const [row] = await db
      .select({ id: fieldDefinitions.id })
      .from(fieldDefinitions)
      .where(and(SCORE_FIELD, sql`lower(${fieldDefinitions.name}) = lower(${name})`, exceptId ? ne(fieldDefinitions.id, exceptId) : undefined));
    return !!row;
  }

  async countScores(fieldId: string): Promise<number | null> {
    const [row] = await this.db
      .select({ scoreCount: count(scoreFieldValues.scoreId) })
      .from(fieldDefinitions)
      .leftJoin(scoreFieldValues, eq(scoreFieldValues.fieldId, fieldDefinitions.id))
      .where(and(eq(fieldDefinitions.id, fieldId), SCORE_FIELD))
      .groupBy(fieldDefinitions.id);
    return row?.scoreCount ?? null;
  }

  async create(id: string, body: CreateFieldBody): Promise<void> {
    await this.db.transaction(async (tx) => {
      await lockImports(tx);
      await tx.insert(fieldDefinitions).values({ id, entity: FIELD_ENTITY.score, name: body.name, type: body.type, required: body.required, position: await nextPosition(tx, fieldDefinitions.position, SCORE_FIELD) });
      if (!body.options.length) return;
      await tx.insert(fieldOptions).values(body.options.map((o, position) => ({ id: uuidv7(), fieldId: id, label: o.label, position })));
    });
  }

  async update(fieldId: string, body: UpdateFieldBody, assertAllowed: (current: FieldDef) => void): Promise<FieldUpdateResult> {
    return retryDeadlock(() => this.db.transaction(async (tx) => {
      await lockImports(tx);
      await tx.select({ id: fieldDefinitions.id }).from(fieldDefinitions).where(and(eq(fieldDefinitions.id, fieldId), SCORE_FIELD)).for('update');
      const current = (await this.list(tx)).find((f) => f.id === fieldId);
      if (!current) return 'not-found';
      assertAllowed(current);
      if (await this.nameTaken(body.name, fieldId, tx)) return 'name-taken';

      await tx.update(fieldDefinitions).set({ name: body.name, required: body.required }).where(eq(fieldDefinitions.id, fieldId));
      const options = body.options.map((o, position) => ({ id: o.id ?? uuidv7(), label: o.label, position }));
      await replaceRows(tx, fieldOptions, eq(fieldOptions.fieldId, fieldId), options.map((o) => ({ ...o, fieldId })));
      const kept = new Set(options.map((o) => o.id));
      const removed = current.options.some((o) => !kept.has(o.id));
      if (removed && options.length) await this.pruneRemovedOptions(tx, { ...current, name: body.name, required: body.required, options });
      return 'updated';
    }));
  }

  async delete(fieldId: string): Promise<boolean> {
    return retryDeadlock(() => this.db.transaction(async (tx) => {
      await lockImports(tx);
      const [result] = await tx.delete(fieldDefinitions).where(and(eq(fieldDefinitions.id, fieldId), SCORE_FIELD));
      return result.affectedRows > 0;
    }));
  }

  async reorder(fieldIds: readonly string[]): Promise<void> {
    await this.db.transaction(async (tx) => {
      await lockImports(tx);
      const current = await tx.select({ id: fieldDefinitions.id }).from(fieldDefinitions).where(SCORE_FIELD).orderBy(asc(fieldDefinitions.position)).for('update');
      assertPermutation(current.map((c) => c.id), fieldIds, 'Field list incomplete or outdated');
      for (const [position, id] of fieldIds.entries()) {
        await tx.update(fieldDefinitions).set({ position }).where(eq(fieldDefinitions.id, id));
      }
    });
  }

  private async pruneRemovedOptions(tx: Tx, field: FieldDef): Promise<void> {
    const rows = await tx.select({ scoreId: scoreFieldValues.scoreId, value: scoreFieldValues.value }).from(scoreFieldValues).where(eq(scoreFieldValues.fieldId, field.id)).for('update');
    for (const row of rows) {
      const value = pruneValues(field, row.value);
      if (JSON.stringify(value) === JSON.stringify(row.value)) continue;
      const cell = and(eq(scoreFieldValues.scoreId, row.scoreId), eq(scoreFieldValues.fieldId, field.id));
      if (value === null) await tx.delete(scoreFieldValues).where(cell);
      else await tx.update(scoreFieldValues).set({ value }).where(cell);
    }
  }
}
