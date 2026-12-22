import { Inject, Injectable } from '@nestjs/common';
import type { CreateFieldBody, FieldDefinitionsResponse, FieldUsageResponse, UpdateFieldBody } from '@vm-web/shared';
import type { FieldDef } from '../common/custom-fields';
import { uuidv7 } from '../common/ids/uuid-v7';
import { ProblemException } from '../common/problem-details/problem.exception';
import { withNameTaken } from '../db/db-errors';
import { FieldsRepository } from './fields.repository';

const WITH_OPTIONS = new Set(['select', 'multiselect']);

@Injectable()
export class FieldsService {
  constructor(@Inject(FieldsRepository) private readonly repo: FieldsRepository) {}

  async list(): Promise<FieldDefinitionsResponse> {
    return { items: (await this.repo.list()).map((f) => ({ ...f, position: f.position ?? 0 })) };
  }

  async create(body: CreateFieldBody): Promise<{ id: string }> {
    this.checkOptions(body.type, body.options);
    if (await this.repo.nameTaken(body.name)) throw ProblemException.conflict('name-taken');
    const id = uuidv7();
    await withNameTaken(() => this.repo.create(id, body));
    return { id };
  }

  async update(fieldId: string, body: UpdateFieldBody): Promise<void> {
    if (await this.repo.nameTaken(body.name, fieldId)) throw ProblemException.conflict('name-taken');
    const updated = await withNameTaken(() => this.repo.update(fieldId, body, (current) => this.checkUpdate(current, body)));
    if (!updated) throw ProblemException.notFound();
  }

  async usage(fieldId: string): Promise<FieldUsageResponse> {
    const scoreCount = await this.repo.countScores(fieldId);
    if (scoreCount === null) throw ProblemException.notFound();
    return { scoreCount };
  }

  async delete(fieldId: string): Promise<void> {
    if (!(await this.repo.delete(fieldId))) throw ProblemException.notFound();
  }

  async reorder(fieldIds: readonly string[]): Promise<void> {
    await this.repo.reorder(fieldIds);
  }

  private checkUpdate(current: FieldDef, body: UpdateFieldBody): void {
    this.checkOptions(current.type, body.options);
    const known = new Set(current.options.map((o) => o.id));
    const unknown = body.options.flatMap((o, i) => (o.id && !known.has(o.id) ? [{ path: `/body/options/${i}/id`, code: 'unknown_option' }] : []));
    if (unknown.length) throw ProblemException.validation(unknown);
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
