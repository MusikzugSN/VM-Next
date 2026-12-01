import { Body, Controller, Get, HttpCode, Inject, Param, Post } from '@nestjs/common';
import {
  API_ROUTES,
  checksSummaryResponseSchema,
  dataQualityResponseSchema,
  deadlinesResponseSchema,
  resolveYearEndBodySchema,
  yearEndCaseParamsSchema,
  yearEndResponseSchema,
  type ResolveYearEndBody,
  type YearEndCaseParams,
} from '@vm-web/shared';
import type { AccessContext } from '../access/access-context';
import type { AccessUser } from '../access/access.repository';
import { CurrentAccess, CurrentUser, RequireMember } from '../access/decorators';
import { ResponseSchema } from '../common/validation/zod-response.interceptor';
import { ZodValidationPipe as Zod } from '../common/validation/zod-validation.pipe';
import { Audit } from '../members-core/audit/audit.decorator';
import { MEMBERSHIP_AUDIT_BLOCK } from '../memberships/memberships.controller';
import { MembershipsService } from '../memberships/memberships.service';
import { ChecksService } from './checks.service';

const R = API_ROUTES.checks;

@RequireMember()
@Controller(R.base)
export class ChecksController {
  constructor(
    @Inject(ChecksService) private readonly checks: ChecksService,
    @Inject(MembershipsService) private readonly memberships: MembershipsService,
  ) {}

  @Get(R.summary.path)
  @ResponseSchema(checksSummaryResponseSchema)
  summary(@CurrentAccess() access: AccessContext) {
    return this.checks.summary(access);
  }

  @Get(R.yearEnd.path)
  @ResponseSchema(yearEndResponseSchema)
  yearEnd(@CurrentAccess() access: AccessContext) {
    return this.memberships.yearEnd(access);
  }

  @Post(R.resolveYearEnd.path)
  @HttpCode(200)
  @Audit('change', MEMBERSHIP_AUDIT_BLOCK, { memberParam: 'memberId' })
  @ResponseSchema(yearEndResponseSchema)
  resolve(@CurrentAccess() access: AccessContext, @CurrentUser() user: AccessUser, @Param(new Zod(yearEndCaseParamsSchema)) p: YearEndCaseParams, @Body(new Zod(resolveYearEndBodySchema)) body: ResolveYearEndBody) {
    return this.memberships.resolve(access, user.id, p.caseId, body.action);
  }

  @Get(R.dataQuality.path)
  @ResponseSchema(dataQualityResponseSchema)
  dataQuality(@CurrentAccess() access: AccessContext) {
    return this.checks.dataQuality(access);
  }

  @Get(R.deadlines.path)
  @ResponseSchema(deadlinesResponseSchema)
  deadlines(@CurrentAccess() access: AccessContext) {
    return this.checks.deadlines(access);
  }
}
