import { Inject, Injectable } from '@nestjs/common';
import type { CustomFieldType } from '@vm-web/shared';
import { and, asc, count, eq, inArray } from 'drizzle-orm';
import { pruneValues, type FieldDef } from '../common/custom-fields';
import { uuidv7 } from '../common/ids/uuid-v7';
import { DATABASE, type Database, type Tx } from '../db/database';
import { withNameTaken } from '../db/db-errors';
import { FIELD_ENTITY, fieldDefinitions, fieldOptions, memberFieldValues } from '../db/schema';
import { assertPermutation, nextPosition, replaceRows } from '../db/table-helpers';

export interface MemberFieldDef extends FieldDef {
  purpose: string;
}

export interface NewMemberField {
  name: string;
  type: CustomFieldType;
  required: boolean;
  purpose: string;
  options: readonly string[];
}

export interface MemberFieldChange {
  name: string;
  required: boolean;
  purpose: string;
  options: readonly { id?: string; label: string }[];
}

const OF_MEMBERS = eq(fieldDefinitions.entity, FIELD_ENTITY.member);
const WITH_OPTIONS: ReadonlySet<string> = new Set(['select', 'multiselect']);

export async function memberFieldDefinitions(db: Database | Tx, lock = false): Promise<MemberFieldDef[]> {
  const query = db.select().from(fieldDefinitions).where(OF_MEMBERS).orderBy(asc(fieldDefinitions.position), asc(fieldDefinitions.name));
  const defs = lock ? await query.for('update') : await query;
  const options = defs.length
    ? await db
        .select({ id: fieldOptions.id, fieldId: fieldOptions.fieldId, label: fieldOptions.label })
        .from(fieldOptions)
        .where(inArray(fieldOptions.fieldId, defs.map((d) => d.id)))
        .orderBy(asc(fieldOptions.position))
    : [];
  return defs.map((d) => ({
    id: d.id,
    name: d.name,
    type: d.type as CustomFieldType,
    required: d.required,
    purpose: d.purpose ?? '',
    position: d.position,
    options: options.filter((o) => o.fieldId === d.id).map((o) => ({ id: o.id, label: o.label })),
  }));
}

export async function writeMemberFieldValues(tx: Tx, memberId: string, fieldIds: readonly string[], values: Readonly<Record<string, unknown>>): Promise<void> {
  if (!fieldIds.length) return;
  await tx.delete(memberFieldValues).where(and(eq(memberFieldValues.memberId, memberId), inArray(memberFieldValues.fieldId, [...fieldIds])));
  const rows = fieldIds.filter((id) => values[id] !== null && values[id] !== undefined).map((fieldId) => ({ memberId, fieldId, value: values[fieldId] }));
  if (rows.length) await tx.insert(memberFieldValues).values(rows);
}

export async function memberFieldValuesOf(db: Database | Tx, memberIds: readonly string[]): Promise<Map<string, Record<string, unknown>>> {
  const byMember = new Map<string, Record<string, unknown>>();
  if (!memberIds.length) return byMember;
  const rows = await db.select().from(memberFieldValues).where(inArray(memberFieldValues.memberId, [...memberIds]));
  for (const row of rows) byMember.set(row.memberId, { ...(byMember.get(row.memberId) ?? {}), [row.fieldId]: row.value });
  return byMember;
}

@Injectable()
export class MemberFieldsRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  definitions(): Promise<MemberFieldDef[]> {
    return memberFieldDefinitions(this.db);
  }

  valuesOf(memberIds: readonly string[]): Promise<Map<string, Record<string, unknown>>> {
    return memberFieldValuesOf(this.db, memberIds);
  }

  async valueCounts(): Promise<Map<string, number>> {
    const rows = await this.db.select({ fieldId: memberFieldValues.fieldId, n: count() }).from(memberFieldValues).groupBy(memberFieldValues.fieldId);
    return new Map(rows.map((r) => [r.fieldId, Number(r.n)]));
  }

  async takenNames(): Promise<Set<string>> {
    const rows = await this.db.select({ name: fieldDefinitions.name }).from(fieldDefinitions).where(OF_MEMBERS);
    return new Set(rows.map((r) => r.name.toLowerCase()));
  }

  create(fields: readonly NewMemberField[]): Promise<{ id: string; options: { id: string; label: string }[] }[]> {
    return withNameTaken(() =>
      this.db.transaction(async (tx) => {
        let position = await nextPosition(tx, fieldDefinitions.position, OF_MEMBERS);
        const created: { id: string; options: { id: string; label: string }[] }[] = [];
        for (const field of fields) {
          const id = uuidv7();
          await tx.insert(fieldDefinitions).values({ id, entity: FIELD_ENTITY.member, name: field.name, type: field.type, required: field.required, purpose: field.purpose, position: position++ });
          const options = field.options.map((label) => ({ id: uuidv7(), label }));
          if (options.length) await tx.insert(fieldOptions).values(options.map((o, i) => ({ ...o, fieldId: id, position: i })));
          created.push({ id, options });
        }
        return created;
      }),
    );
  }

  update(fieldId: string, change: MemberFieldChange): Promise<{ before: MemberFieldDef } | 'not-found' | { unknownOptions: number[] }> {
    return withNameTaken(() =>
      this.db.transaction(async (tx) => {
        const before = (await memberFieldDefinitions(tx, true)).find((d) => d.id === fieldId);
        if (!before) return 'not-found' as const;
        const known = new Set(before.options.map((o) => o.id));
        const unknownOptions = change.options.flatMap((o, i) => (o.id && !known.has(o.id) ? [i] : []));
        if (unknownOptions.length) return { unknownOptions };
        await tx.update(fieldDefinitions).set({ name: change.name, required: change.required, purpose: change.purpose }).where(eq(fieldDefinitions.id, fieldId));
        const options = change.options.map((o, position) => ({ id: o.id ?? uuidv7(), label: o.label, position }));
        await replaceRows(tx, fieldOptions, eq(fieldOptions.fieldId, fieldId), options.map((o) => ({ ...o, fieldId })));
        if (WITH_OPTIONS.has(before.type)) await pruneOptionValues(tx, { ...before, options });
        return { before };
      }),
    );
  }

  delete(fieldId: string): Promise<{ before: MemberFieldDef } | 'not-found'> {
    return this.db.transaction(async (tx) => {
      const before = (await memberFieldDefinitions(tx, true)).find((d) => d.id === fieldId);
      if (!before) return 'not-found' as const;
      await tx.delete(fieldDefinitions).where(eq(fieldDefinitions.id, fieldId));
      return { before };
    });
  }

  reorder(fieldIds: readonly string[]): Promise<void> {
    return this.db.transaction(async (tx) => {
      const current = await tx.select({ id: fieldDefinitions.id }).from(fieldDefinitions).where(OF_MEMBERS).orderBy(asc(fieldDefinitions.position)).for('update');
      assertPermutation(current.map((c) => c.id), fieldIds, 'Field list incomplete or outdated');
      for (const [position, id] of fieldIds.entries()) await tx.update(fieldDefinitions).set({ position }).where(eq(fieldDefinitions.id, id));
    });
  }
}

async function pruneOptionValues(tx: Tx, def: FieldDef): Promise<void> {
  const rows = await tx.select({ memberId: memberFieldValues.memberId, value: memberFieldValues.value }).from(memberFieldValues).where(eq(memberFieldValues.fieldId, def.id));
  for (const row of rows) {
    const value = pruneValues(def, row.value);
    if (JSON.stringify(value) === JSON.stringify(row.value)) continue;
    const where = and(eq(memberFieldValues.memberId, row.memberId), eq(memberFieldValues.fieldId, def.id));
    if (value === null) await tx.delete(memberFieldValues).where(where);
    else await tx.update(memberFieldValues).set({ value }).where(where);
  }
}
