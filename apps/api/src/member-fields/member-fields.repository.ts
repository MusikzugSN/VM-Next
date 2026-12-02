import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, inArray } from 'drizzle-orm';
import type { CustomFieldType, MemberField } from '@vm-web/shared';
import { uuidv7 } from '../common/ids/uuid-v7';
import { DATABASE, type Database } from '../db/database';
import { withNameTaken } from '../db/db-errors';
import { memberFieldDefinitions, memberFieldOptions, memberFieldValues } from '../db/schema';
import { assertPermutation, nextPosition, replaceRows } from '../db/table-helpers';
import { pruneValues } from '../scores/custom-fields';

export interface FieldInput {
  name: string;
  type: CustomFieldType;
  required: boolean;
  purpose: string;
  options: { id?: string; label: string }[];
}

@Injectable()
export class MemberFieldsRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async fields(): Promise<MemberField[]> {
    const defs = await this.db.select().from(memberFieldDefinitions).orderBy(asc(memberFieldDefinitions.position), asc(memberFieldDefinitions.name));
    const options = await this.db.select().from(memberFieldOptions).orderBy(asc(memberFieldOptions.position));
    return defs.map((d) => ({
      id: d.id,
      name: d.name,
      type: d.type,
      required: d.required,
      purpose: d.purpose,
      position: d.position,
      options: options.filter((o) => o.fieldId === d.id).map((o) => ({ id: o.id, label: o.label })),
    }));
  }

  create(input: FieldInput): Promise<string> {
    const id = uuidv7();
    return withNameTaken(() =>
      this.db.transaction(async (tx) => {
        await tx.insert(memberFieldDefinitions).values({ id, name: input.name, type: input.type, required: input.required, purpose: input.purpose, position: await nextPosition(tx, memberFieldDefinitions.position) });
        if (input.options.length) await tx.insert(memberFieldOptions).values(input.options.map((o, position) => ({ id: uuidv7(), fieldId: id, label: o.label, position })));
        return id;
      }),
    );
  }

  update(id: string, input: FieldInput): Promise<'updated' | 'not-found' | 'type-changed' | 'unknown-option'> {
    return withNameTaken(() =>
      this.db.transaction(async (tx) => {
        const [def] = await tx.select().from(memberFieldDefinitions).where(eq(memberFieldDefinitions.id, id)).for('update');
        if (!def) return 'not-found';
        if (def.type !== input.type) return 'type-changed';
        const known = new Set((await tx.select({ id: memberFieldOptions.id }).from(memberFieldOptions).where(eq(memberFieldOptions.fieldId, id))).map((o) => o.id));
        if (input.options.some((o) => o.id && !known.has(o.id))) return 'unknown-option';
        await tx.update(memberFieldDefinitions).set({ name: input.name, required: input.required, purpose: input.purpose }).where(eq(memberFieldDefinitions.id, id));
        const options = input.options.map((o, position) => ({ id: o.id ?? uuidv7(), fieldId: id, label: o.label, position }));
        await replaceRows(tx, memberFieldOptions, eq(memberFieldOptions.fieldId, id), options);
        const field = { id, name: input.name, type: def.type, required: input.required, options };
        for (const row of await tx.select().from(memberFieldValues).where(eq(memberFieldValues.fieldId, id))) {
          const value = pruneValues(field, row.value);
          if (JSON.stringify(value) === JSON.stringify(row.value)) continue;
          const where = and(eq(memberFieldValues.memberId, row.memberId), eq(memberFieldValues.fieldId, id));
          if (value === null) await tx.delete(memberFieldValues).where(where);
          else await tx.update(memberFieldValues).set({ value }).where(where);
        }
        return 'updated';
      }),
    );
  }

  async delete(id: string): Promise<boolean> {
    const [result] = await this.db.delete(memberFieldDefinitions).where(eq(memberFieldDefinitions.id, id));
    return result.affectedRows > 0;
  }

  reorder(ids: readonly string[]): Promise<void> {
    return this.db.transaction(async (tx) => {
      const current = await tx.select({ id: memberFieldDefinitions.id }).from(memberFieldDefinitions).for('update');
      assertPermutation(
        current.map((c) => c.id),
        ids,
        'Field list does not match',
      );
      for (const [position, id] of ids.entries()) await tx.update(memberFieldDefinitions).set({ position }).where(eq(memberFieldDefinitions.id, id));
    });
  }

  async values(memberIds: readonly string[]): Promise<Map<string, Record<string, unknown>>> {
    const result = new Map<string, Record<string, unknown>>();
    if (!memberIds.length) return result;
    const rows = await this.db.select().from(memberFieldValues).where(inArray(memberFieldValues.memberId, [...memberIds]));
    for (const row of rows) result.set(row.memberId, { ...(result.get(row.memberId) ?? {}), [row.fieldId]: row.value });
    return result;
  }

  async replaceValues(memberId: string, values: Record<string, unknown>): Promise<Record<string, unknown>> {
    return this.db.transaction(async (tx) => {
      const before = Object.fromEntries((await tx.select().from(memberFieldValues).where(eq(memberFieldValues.memberId, memberId)).for('update')).map((r) => [r.fieldId, r.value]));
      await replaceRows(
        tx,
        memberFieldValues,
        eq(memberFieldValues.memberId, memberId),
        Object.entries(values).map(([fieldId, value]) => ({ memberId, fieldId, value })),
      );
      return before;
    });
  }
}
