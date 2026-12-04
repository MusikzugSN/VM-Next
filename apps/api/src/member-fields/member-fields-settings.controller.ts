import { Body, Controller, Get, HttpCode, Inject, Param, Post } from '@nestjs/common';
import {
  API_ROUTES,
  memberFieldParamsSchema,
  memberFieldsResponseSchema,
  reorderMemberFieldsBodySchema,
  saveMemberFieldBodySchema,
  type MemberFieldParams,
  type ReorderMemberFieldsBody,
  type SaveMemberFieldBody,
} from '@vm-web/shared';
import type { AccessContext } from '../access/access-context';
import { CurrentAccess, RequireMember, RequirePermission } from '../access/decorators';
import { ResponseSchema } from '../common/validation/zod-response.interceptor';
import { ZodValidationPipe as Zod } from '../common/validation/zod-validation.pipe';
import { Audit } from '../members-core/audit/audit.decorator';
import { MemberFieldsService } from './member-fields.service';

const R = API_ROUTES.memberSettings;
export const MEMBER_FIELDS_AUDIT_BLOCK = 'member-fields';

@Controller(R.base)
export class MemberFieldsSettingsController {
  constructor(@Inject(MemberFieldsService) private readonly fields: MemberFieldsService) {}

  @Get(R.fields.path)
  @RequireMember()
  @ResponseSchema(memberFieldsResponseSchema)
  list(@CurrentAccess() access: AccessContext) {
    return this.fields.list(access);
  }

  @Post(R.saveField.path)
  @HttpCode(200)
  @RequirePermission('member.settings')
  @Audit('change', MEMBER_FIELDS_AUDIT_BLOCK)
  @ResponseSchema(memberFieldsResponseSchema)
  save(@CurrentAccess() access: AccessContext, @Body(new Zod(saveMemberFieldBodySchema)) body: SaveMemberFieldBody) {
    return this.fields.save(access, body);
  }

  @Post(R.deleteField.path)
  @HttpCode(200)
  @RequirePermission('member.settings')
  @Audit('change', MEMBER_FIELDS_AUDIT_BLOCK)
  @ResponseSchema(memberFieldsResponseSchema)
  delete(@CurrentAccess() access: AccessContext, @Param(new Zod(memberFieldParamsSchema)) p: MemberFieldParams) {
    return this.fields.delete(access, p.fieldId);
  }

  @Post(R.reorderFields.path)
  @HttpCode(200)
  @RequirePermission('member.settings')
  @ResponseSchema(memberFieldsResponseSchema)
  reorder(@CurrentAccess() access: AccessContext, @Body(new Zod(reorderMemberFieldsBodySchema)) body: ReorderMemberFieldsBody) {
    return this.fields.reorder(access, body.fieldIds);
  }
}
