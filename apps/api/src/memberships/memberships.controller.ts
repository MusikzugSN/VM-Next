import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query } from '@nestjs/common';
import {
  addPersonBodySchema,
  API_ROUTES,
  changeModelBodySchema,
  groupSearchQuerySchema,
  groupSearchResponseSchema,
  membershipDetailSchema,
  membershipParamsSchema,
  overrideLimitBodySchema,
  removePersonBodySchema,
  setPayerBodySchema,
  type AddPersonBody,
  type ChangeModelBody,
  type GroupSearchQuery,
  type MembershipParams,
  type OverrideLimitBody,
  type RemovePersonBody,
  type SetPayerBody,
} from '@vm-web/shared';
import type { AccessContext } from '../access/access-context';
import type { AccessUser } from '../access/access.repository';
import { CurrentAccess, CurrentUser, RequireMember } from '../access/decorators';
import { ResponseSchema } from '../common/validation/zod-response.interceptor';
import { ZodValidationPipe as Zod } from '../common/validation/zod-validation.pipe';
import { Audit } from '../members-core/audit/audit.decorator';
import { MembershipsService } from './memberships.service';

const R = API_ROUTES.memberships;
export const MEMBERSHIP_AUDIT_BLOCK = 'membership';

@RequireMember()
@Controller(R.base)
export class MembershipsController {
  constructor(@Inject(MembershipsService) private readonly memberships: MembershipsService) {}

  @Get(R.groupSearch.path)
  @ResponseSchema(groupSearchResponseSchema)
  groupSearch(@CurrentAccess() access: AccessContext, @Query(new Zod(groupSearchQuerySchema)) query: GroupSearchQuery) {
    return this.memberships.groupSearch(access, query);
  }

  @Get(R.detail.path)
  @Audit('read', MEMBERSHIP_AUDIT_BLOCK, { memberParam: 'memberId' })
  @ResponseSchema(membershipDetailSchema)
  detail(@CurrentAccess() access: AccessContext, @Param(new Zod(membershipParamsSchema)) p: MembershipParams) {
    return this.memberships.detail(access, p.membershipId);
  }

  @Post(R.addPerson.path)
  @HttpCode(200)
  @Audit('change', MEMBERSHIP_AUDIT_BLOCK, { memberParam: 'memberId' })
  @ResponseSchema(membershipDetailSchema)
  addPerson(@CurrentAccess() access: AccessContext, @Param(new Zod(membershipParamsSchema)) p: MembershipParams, @Body(new Zod(addPersonBodySchema)) body: AddPersonBody) {
    return this.memberships.addPerson(access, p.membershipId, body);
  }

  @Post(R.removePerson.path)
  @HttpCode(200)
  @Audit('change', MEMBERSHIP_AUDIT_BLOCK, { memberParam: 'memberId' })
  @ResponseSchema(membershipDetailSchema)
  removePerson(@CurrentAccess() access: AccessContext, @CurrentUser() user: AccessUser, @Param(new Zod(membershipParamsSchema)) p: MembershipParams, @Body(new Zod(removePersonBodySchema)) body: RemovePersonBody) {
    return this.memberships.removePerson(access, user.id, p.membershipId, body);
  }

  @Post(R.changeModel.path)
  @HttpCode(200)
  @Audit('change', MEMBERSHIP_AUDIT_BLOCK, { memberParam: 'memberId' })
  @ResponseSchema(membershipDetailSchema)
  changeModel(@CurrentAccess() access: AccessContext, @CurrentUser() user: AccessUser, @Param(new Zod(membershipParamsSchema)) p: MembershipParams, @Body(new Zod(changeModelBodySchema)) body: ChangeModelBody) {
    return this.memberships.changeModel(access, user.id, p.membershipId, body);
  }

  @Post(R.setPayer.path)
  @HttpCode(200)
  @Audit('change', MEMBERSHIP_AUDIT_BLOCK, { memberParam: 'memberId' })
  @ResponseSchema(membershipDetailSchema)
  setPayer(@CurrentAccess() access: AccessContext, @Param(new Zod(membershipParamsSchema)) p: MembershipParams, @Body(new Zod(setPayerBodySchema)) body: SetPayerBody) {
    return this.memberships.setPayer(access, p.membershipId, body);
  }

  @Post(R.overrideLimit.path)
  @HttpCode(200)
  @Audit('change', MEMBERSHIP_AUDIT_BLOCK, { memberParam: 'memberId' })
  @ResponseSchema(membershipDetailSchema)
  overrideLimit(@CurrentAccess() access: AccessContext, @CurrentUser() user: AccessUser, @Param(new Zod(membershipParamsSchema)) p: MembershipParams, @Body(new Zod(overrideLimitBodySchema)) body: OverrideLimitBody) {
    return this.memberships.overrideLimit(access, user.id, p.membershipId, body);
  }
}
