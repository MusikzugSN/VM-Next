import { Inject, Injectable } from '@nestjs/common';
import { MEMBER_FIELD_LIMITS, type CreateMemberFieldBody, type CustomFieldType, type MemberField, type MemberFieldsResponse, type UpdateMemberFieldBody, type ValidationError } from '@vm-web/shared';
import { ProblemException } from '../common/problem-details/problem.exception';
import { AuditRecorder } from '../members-core/audit/audit-recorder';
import { MemberFieldsRepository, type MemberFieldDef, type NewMemberField } from './member-fields.repository';

export const MEMBER_FIELDS_AUDIT_BLOCK = 'member-fields';
const WITH_OPTIONS: ReadonlySet<string> = new Set(['select', 'multiselect']);

function auditView(def: Pick<MemberFieldDef, 'name' | 'type' | 'required' | 'purpose'> & { options: readonly { label: string }[] }) {
  return { type: def.type, required: def.required, purpose: def.purpose, options: def.options.map((o) => o.label).join(', ') || null };
}

export function toMemberField(def: MemberFieldDef): MemberField {
  return { id: def.id, name: def.name, type: def.type, required: def.required, purpose: def.purpose, position: def.position ?? 0, options: def.options };
}

@Injectable()
export class MemberFieldsService {
  constructor(
    @Inject(MemberFieldsRepository) private readonly repo: MemberFieldsRepository,
    @Inject(AuditRecorder) private readonly audit: AuditRecorder,
  ) {}

  async list(): Promise<MemberFieldsResponse> {
    const [defs, counts] = await Promise.all([this.repo.definitions(), this.repo.valueCounts()]);
    return { items: defs.map((d) => ({ ...toMemberField(d), valueCount: counts.get(d.id) ?? 0 })) };
  }

  async fields(): Promise<MemberField[]> {
    return (await this.repo.definitions()).map(toMemberField);
  }

  async create(body: CreateMemberFieldBody): Promise<{ id: string }> {
    checkOptions(body.type, body.options.length, '/body/options');
    if ((await this.repo.takenNames()).has(body.name.toLowerCase())) throw ProblemException.conflict('name-taken');
    const [created] = await this.repo.create([{ name: body.name, type: body.type, required: body.required, purpose: body.purpose, options: body.options.map((o) => o.label) }]);
    this.audit.diff(null, auditView({ ...body, options: body.options }), { prefix: body.name });
    return { id: created.id };
  }

  async createMany(fields: readonly NewMemberField[], pathOf: (index: number) => string): Promise<{ id: string; options: { id: string; label: string }[] }[]> {
    const taken = await this.repo.takenNames();
    const errors: ValidationError[] = [];
    fields.forEach((field, i) => {
      const key = field.name.toLowerCase();
      if (taken.has(key)) errors.push({ path: `${pathOf(i)}/name`, code: 'name_taken' });
      taken.add(key);
      if (WITH_OPTIONS.has(field.type) && field.options.length > MEMBER_FIELD_LIMITS.options) errors.push({ path: `${pathOf(i)}/type`, code: 'too_many_options' });
      if (WITH_OPTIONS.has(field.type) && !field.options.length) errors.push({ path: `${pathOf(i)}/type`, code: 'no_options' });
    });
    if (errors.length) throw ProblemException.validation(errors);
    const created = await this.repo.create(fields);
    fields.forEach((field) => this.audit.diff(null, auditView({ ...field, options: field.options.map((label) => ({ label })) }), { prefix: field.name }));
    return created;
  }

  async update(fieldId: string, body: UpdateMemberFieldBody): Promise<void> {
    const current = (await this.repo.definitions()).find((d) => d.id === fieldId);
    if (!current) throw ProblemException.notFound();
    checkOptions(current.type, body.options.length, '/body/options');
    const result = await this.repo.update(fieldId, { name: body.name, required: body.required, purpose: body.purpose, options: body.options });
    if (result === 'not-found') throw ProblemException.notFound();
    if ('unknownOptions' in result) throw ProblemException.validation(result.unknownOptions.map((i) => ({ path: `/body/options/${i}/id`, code: 'unknown_option' })));
    this.audit.diff({ name: result.before.name, ...auditView(result.before) }, { name: body.name, ...auditView({ ...result.before, ...body }) }, { prefix: result.before.name });
  }

  async delete(fieldId: string): Promise<void> {
    const result = await this.repo.delete(fieldId);
    if (result === 'not-found') throw ProblemException.notFound();
    this.audit.change({ field: result.before.name, oldValue: result.before.purpose, newValue: null });
  }

  reorder(fieldIds: readonly string[]): Promise<void> {
    return this.repo.reorder(fieldIds);
  }
}

function checkOptions(type: CustomFieldType, count: number, path: string): void {
  if (!WITH_OPTIONS.has(type) && count) throw ProblemException.validation([{ path, code: 'options_not_allowed' }]);
  if (WITH_OPTIONS.has(type) && !count) throw ProblemException.validation([{ path, code: 'too_small' }]);
}
