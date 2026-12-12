import { Inject, Injectable } from '@nestjs/common';
import type { CreateFieldBody, FieldDefinitionsResponse, FieldUsageResponse, UpdateFieldBody } from '@vm-web/shared';
import { and, asc, eq } from 'drizzle-orm';
import { uuidv7 } from '../common/ids/uuid-v7';
import { ProblemException } from '../common/problem-details/problem.exception';
import { withNameTaken } from '../db/db-errors';
import { FIELD_ENTITY, fieldDefinitions, fieldOptions, scoreFieldValues } from '../db/schema';
import { pruneValues, type FieldDef } from '../common/custom-fields';
import { ScoresRepository } from './scores.repository';
import { assertPermutation, nextPosition, replaceRows } from '../db/table-helpers';

const WITH_OPTIONS = new Set(['select', 'multiselect']);

@Injectable()
export class FieldsService {
  constructor(@Inject(ScoresRepository) private readonly repo: ScoresRepository) {}

  async list(): Promise<FieldDefinitionsResponse> {
    return { items: (await this.repo.fields()).map((f) => ({ ...f, position: f.position ?? 0 })) };
  }

  async create(body: CreateFieldBody): Promise<{ id: string }> {
    this.checkOptions(body.type, body.options);
    if (await this.repo.fieldNameTaken(body.name)) throw ProblemException.conflict('name-taken');
    const id = uuidv7();
    await withNameTaken(() =>
      this.repo.db.transaction(async (tx) => {
        await tx.insert(fieldDefinitions).values({ id, entity: FIELD_ENTITY.score, name: body.name, type: body.type, required: body.required, position: await nextPosition(tx, fieldDefinitions.position, eq(fieldDefinitions.entity, FIELD_ENTITY.score)) });
        if (body.options.length) {
          await tx.insert(fieldOptions).values(body.options.map((o, position) => ({ id: uuidv7(), fieldId: id, label: o.label, position })));
        }
      }),
    );
    return { id };
  }

  async update(fieldId: string, body: UpdateFieldBody): Promise<void> {
    const def = (await this.repo.fields()).find((f) => f.id === fieldId);
    if (!def) throw ProblemException.notFound();
    this.checkOptions(def.type, body.options);
    const known = new Set(def.options.map((o) => o.id));
    const unknown = body.options.map((o, i) => [o, i] as const).filter(([o]) => o.id && !known.has(o.id));
    if (unknown.length) {
      throw ProblemException.validation(unknown.map(([, i]) => ({ path: `/body/options/${i}/id`, code: 'unknown_option' })));
    }
    if (await this.repo.fieldNameTaken(body.name, fieldId)) throw ProblemException.conflict('name-taken');

    await withNameTaken(() =>
      this.repo.db.transaction(async (tx) => {
        await tx.update(fieldDefinitions).set({ name: body.name, required: body.required }).where(eq(fieldDefinitions.id, fieldId));
        const options = body.options.map((o, position) => ({ id: o.id ?? uuidv7(), label: o.label, position }));
        await replaceRows(tx, fieldOptions, eq(fieldOptions.fieldId, fieldId), options.map((o) => ({ ...o, fieldId })));

        const updated: FieldDef = { ...def, name: body.name, required: body.required, options };
        if (WITH_OPTIONS.has(def.type)) {
          const rows = await tx.select({ scoreId: scoreFieldValues.scoreId, value: scoreFieldValues.value }).from(scoreFieldValues).where(eq(scoreFieldValues.fieldId, fieldId));
          for (const row of rows) {
            const value = pruneValues(updated, row.value);
            if (JSON.stringify(value) === JSON.stringify(row.value)) continue;
            if (value === null) await tx.delete(scoreFieldValues).where(and(eq(scoreFieldValues.scoreId, row.scoreId), eq(scoreFieldValues.fieldId, fieldId)));
            else await tx.update(scoreFieldValues).set({ value }).where(and(eq(scoreFieldValues.scoreId, row.scoreId), eq(scoreFieldValues.fieldId, fieldId)));
          }
        }
      }),
    );
  }

  async usage(fieldId: string): Promise<FieldUsageResponse> {
    const scoreCount = await this.repo.countScoresWithField(fieldId);
    if (scoreCount === null) throw ProblemException.notFound();
    return { scoreCount };
  }

  async delete(fieldId: string): Promise<void> {
    const [result] = await this.repo.db.delete(fieldDefinitions).where(and(eq(fieldDefinitions.id, fieldId), eq(fieldDefinitions.entity, FIELD_ENTITY.score)));
    if (!result.affectedRows) throw ProblemException.notFound();
  }

  async reorder(fieldIds: readonly string[]): Promise<void> {
    await this.repo.db.transaction(async (tx) => {
      const current = await tx.select({ id: fieldDefinitions.id }).from(fieldDefinitions).where(eq(fieldDefinitions.entity, FIELD_ENTITY.score)).orderBy(asc(fieldDefinitions.position));
      assertPermutation(current.map((c) => c.id), fieldIds, 'Field list incomplete or outdated');
      for (const [position, id] of fieldIds.entries()) {
        await tx.update(fieldDefinitions).set({ position }).where(eq(fieldDefinitions.id, id));
      }
    });
  }

  private checkOptions(type: string, options: readonly unknown[]): void {
    if (!WITH_OPTIONS.has(type) && options.length) {
      throw ProblemException.validation([{ path: '/body/options', code: 'options_not_allowed' }]);
    }
    if (WITH_OPTIONS.has(type) && !options.length) {
      throw ProblemException.validation([{ path: '/body/options', code: 'too_small' }]);
    }
  }
}
