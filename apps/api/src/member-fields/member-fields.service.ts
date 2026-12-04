import { Inject, Injectable, Optional, type OnModuleInit } from '@nestjs/common';
import { MEMBER_FIELD_LIMITS, type MemberCustomFieldsResponse, type MemberField, type MemberFieldsResponse, type SaveMemberFieldBody, type ValidationError } from '@vm-web/shared';
import type { AccessContext } from '../access/access-context';
import { mayOnMember } from '../access/member-visibility';
import { ProblemException } from '../common/problem-details/problem.exception';
import { AuditRecorder } from '../members-core/audit/audit-recorder';
import { MemberAccessRepository } from '../members-core/member-access.repository';
import { MemberScopeService } from '../members-core/member-scope.service';
import { displayValue, validateCustomValues } from '../scores/custom-fields';
import { escapeMarkdownInline } from '../legal/legal-renderer';
import { LegalService } from '../legal/legal.service';
import { MEMBER_FIELD_TEXTS } from './member-field-texts';
import { MemberFieldsRepository } from './member-fields.repository';

const WITH_OPTIONS = new Set(['select', 'multiselect']);

@Injectable()
export class MemberFieldsService implements OnModuleInit {
  constructor(
    @Inject(MemberFieldsRepository) private readonly repo: MemberFieldsRepository,
    @Inject(MemberAccessRepository) private readonly memberAccess: MemberAccessRepository,
    @Inject(MemberScopeService) private readonly scope: MemberScopeService,
    @Inject(AuditRecorder) private readonly audit: AuditRecorder,
    @Optional() @Inject(LegalService) private readonly legal: LegalService | null,
  ) {}

  onModuleInit(): void {
    this.legal?.setPrivacyAppendix(() => this.privacyAppendix());
  }

  async privacyAppendix(): Promise<string> {
    const fields = await this.repo.fields();
    if (!fields.length) return '';
    const t = MEMBER_FIELD_TEXTS;
    const lines = fields.map((f) => `- **${escapeMarkdownInline(f.name)}** (${f.required ? t.required : t.optional}): ${escapeMarkdownInline(f.purpose)}`);
    return [t.heading, '', t.intro, '', ...lines].join('\n');
  }

  fields(): Promise<MemberField[]> {
    return this.repo.fields();
  }

  async list(access: AccessContext): Promise<MemberFieldsResponse> {
    if (!access.has('member.settings') && !access.anyEnsemble.has('member.read')) throw ProblemException.forbidden();
    return { items: await this.repo.fields() };
  }

  async save(access: AccessContext, body: SaveMemberFieldBody): Promise<MemberFieldsResponse> {
    this.assertSettings(access);
    if (!WITH_OPTIONS.has(body.type) && body.options.length) throw ProblemException.validation([{ path: '/body/options', code: 'too_big' }]);
    if (WITH_OPTIONS.has(body.type) && !body.options.length) throw ProblemException.validation([{ path: '/body/options', code: 'too_small' }]);
    const before = body.id ? (await this.repo.fields()).find((f) => f.id === body.id) : undefined;
    if (!body.id) {
      if ((await this.repo.create(body, MEMBER_FIELD_LIMITS.fields)) === 'too-many') throw ProblemException.validation([{ path: '/body', code: 'too_big' }], 'Too many fields');
    } else {
      const result = await this.repo.update(body.id, body);
      if (result.status === 'not-found') throw ProblemException.notFound();
      if (result.status === 'type-changed') throw ProblemException.validation([{ path: '/body/type', code: 'invalid_value' }]);
      if (result.status !== 'updated') throw ProblemException.validation([{ path: '/body/options', code: 'unknown_option' }]);
      const field = { ...(before as MemberField), options: result.options };
      for (const change of result.changed) this.audit.change({ field: `field.${body.name}`, oldValue: displayValue(before as MemberField, change.before), newValue: change.after === null ? null : displayValue(field, change.after), memberId: change.memberId });
    }
    this.audit.diff(before ? { name: before.name, required: before.required, purpose: before.purpose } : null, { name: body.name, required: body.required, purpose: body.purpose }, { prefix: `field.${body.name}`, memberId: null });
    return { items: await this.repo.fields() };
  }

  async delete(access: AccessContext, fieldId: string): Promise<MemberFieldsResponse> {
    this.assertSettings(access);
    const field = (await this.repo.fields()).find((f) => f.id === fieldId);
    if (!field) throw ProblemException.notFound();
    const removed = await this.repo.delete(fieldId);
    if (!removed) throw ProblemException.notFound();
    this.audit.change({ field: `field.${field.name}`, oldValue: field.purpose, newValue: null, memberId: null });
    for (const value of removed.values) this.audit.change({ field: `field.${field.name}`, oldValue: displayValue(field, value.value), newValue: null, memberId: value.memberId });
    return { items: await this.repo.fields() };
  }

  async reorder(access: AccessContext, fieldIds: readonly string[]): Promise<MemberFieldsResponse> {
    this.assertSettings(access);
    await this.repo.reorder(fieldIds);
    return { items: await this.repo.fields() };
  }

  async memberValues(access: AccessContext, memberId: string): Promise<MemberCustomFieldsResponse> {
    const ensembleIds = (await this.memberAccess.activeEnsembleIds(memberId, this.scope.today())) ?? [];
    const [fields, values] = await Promise.all([this.repo.fields(), this.repo.values([memberId])]);
    return { fields, values: (values.get(memberId) ?? {}) as MemberCustomFieldsResponse['values'], canWrite: mayOnMember(access, 'member.write', ensembleIds) };
  }

  async saveMemberValues(access: AccessContext, memberId: string, input: Record<string, unknown>): Promise<MemberCustomFieldsResponse> {
    const result = await this.repo.replaceValues(memberId, (fields) => this.check(fields, input, '/body/values'));
    this.recordDiff(result.fields, memberId, result.before, result.values);
    return this.memberValues(access, memberId);
  }

  check(fields: readonly MemberField[], input: Record<string, unknown>, pathPrefix: string): Record<string, unknown> {
    const { values, errors } = validateCustomValues(fields, input, pathPrefix);
    if (errors.length) throw ProblemException.validation(errors as ValidationError[]);
    return values;
  }

  validate(fields: readonly MemberField[], input: Record<string, unknown>, pathPrefix: string): { values: Record<string, unknown>; errors: ValidationError[] } {
    return validateCustomValues(fields, input, pathPrefix);
  }

  recordNew(memberId: string, fields: readonly MemberField[], values: Record<string, unknown>): void {
    this.recordDiff(fields, memberId, {}, values);
  }

  display(field: MemberField, value: unknown): string {
    return displayValue(field, value);
  }

  valuesOf(memberIds: readonly string[]): Promise<Map<string, Record<string, unknown>>> {
    return this.repo.values(memberIds);
  }

  private recordDiff(fields: readonly MemberField[], memberId: string, before: Record<string, unknown>, after: Record<string, unknown>): void {
    for (const field of fields) {
      const oldValue = field.id in before ? displayValue(field, before[field.id]) : null;
      const newValue = field.id in after ? displayValue(field, after[field.id]) : null;
      if (oldValue !== newValue) this.audit.change({ field: `field.${field.name}`, oldValue, newValue, memberId });
    }
  }

  private assertSettings(access: AccessContext): void {
    if (!access.has('member.settings')) throw ProblemException.forbidden();
  }
}
