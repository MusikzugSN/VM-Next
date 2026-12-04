import { Body, Controller, Get, HttpCode, Inject, Param, Post } from '@nestjs/common';
import {
  API_ROUTES,
  memberCustomFieldsResponseSchema,
  memberParamsSchema,
  saveMemberCustomFieldsBodySchema,
  type MemberParams,
  type SaveMemberCustomFieldsBody,
} from '@vm-web/shared';
import type { AccessContext } from '../access/access-context';
import { CurrentAccess, RequirePermission } from '../access/decorators';
import { ResponseSchema } from '../common/validation/zod-response.interceptor';
import { ZodValidationPipe as Zod } from '../common/validation/zod-validation.pipe';
import { Audit } from '../members-core/audit/audit.decorator';
import { MemberFieldsService } from './member-fields.service';

const R = API_ROUTES.members;
const MEMBER = 'param:memberId' as const;
export const CUSTOM_FIELDS_AUDIT_BLOCK = 'custom-fields';

@Controller(R.base)
export class MemberFieldValuesController {
  constructor(@Inject(MemberFieldsService) private readonly fields: MemberFieldsService) {}

  @Get(R.customFields.path)
  @RequirePermission('member.read', { memberFrom: MEMBER })
  @Audit('read', CUSTOM_FIELDS_AUDIT_BLOCK, { memberParam: 'memberId' })
  @ResponseSchema(memberCustomFieldsResponseSchema)
  values(@CurrentAccess() access: AccessContext, @Param(new Zod(memberParamsSchema)) p: MemberParams) {
    return this.fields.memberValues(access, p.memberId);
  }

  @Post(R.saveCustomFields.path)
  @HttpCode(200)
  @RequirePermission('member.write', { memberFrom: MEMBER })
  @Audit('change', CUSTOM_FIELDS_AUDIT_BLOCK, { memberParam: 'memberId' })
  @ResponseSchema(memberCustomFieldsResponseSchema)
  save(@CurrentAccess() access: AccessContext, @Param(new Zod(memberParamsSchema)) p: MemberParams, @Body(new Zod(saveMemberCustomFieldsBodySchema)) body: SaveMemberCustomFieldsBody) {
    return this.fields.saveMemberValues(access, p.memberId, body.values);
  }
}
