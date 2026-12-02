import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query } from '@nestjs/common';
import {
  acceptApplicationBodySchema,
  acceptApplicationResponseSchema,
  API_ROUTES,
  applicationParamsSchema,
  applicationSchema,
  rejectApplicationBodySchema,
  requestsInboxQuerySchema,
  requestsInboxResponseSchema,
  type AcceptApplicationBody,
  type ApplicationParams,
  type RejectApplicationBody,
  type RequestsInboxQuery,
} from '@vm-web/shared';
import type { AccessContext } from '../access/access-context';
import type { AccessUser } from '../access/access.repository';
import { CurrentAccess, CurrentUser, RequireMember, RequirePermission } from '../access/decorators';
import { ResponseSchema } from '../common/validation/zod-response.interceptor';
import { ZodValidationPipe as Zod } from '../common/validation/zod-validation.pipe';
import { Audit } from '../members-core/audit/audit.decorator';
import { ApplicationsService } from './applications.service';

const R = API_ROUTES.requests;
export const APPLICATIONS_AUDIT_BLOCK = 'applications';

@Controller(R.base)
export class ApplicationsController {
  constructor(@Inject(ApplicationsService) private readonly applications: ApplicationsService) {}

  @Get(R.inbox.path)
  @RequireMember()
  @ResponseSchema(requestsInboxResponseSchema)
  inbox(@CurrentAccess() access: AccessContext, @Query(new Zod(requestsInboxQuerySchema)) query: RequestsInboxQuery) {
    return this.applications.inbox(access, query);
  }

  @Get(R.application.path)
  @RequirePermission('member.applications')
  @Audit('read', APPLICATIONS_AUDIT_BLOCK, { memberParam: 'memberId' })
  @ResponseSchema(applicationSchema)
  application(@CurrentAccess() access: AccessContext, @Param(new Zod(applicationParamsSchema)) p: ApplicationParams) {
    return this.applications.detail(access, p.applicationId);
  }

  @Post(R.acceptApplication.path)
  @HttpCode(200)
  @RequirePermission('member.applications')
  @Audit('change', APPLICATIONS_AUDIT_BLOCK, { memberParam: 'memberId' })
  @ResponseSchema(acceptApplicationResponseSchema)
  accept(@CurrentAccess() access: AccessContext, @CurrentUser() user: AccessUser, @Param(new Zod(applicationParamsSchema)) p: ApplicationParams, @Body(new Zod(acceptApplicationBodySchema)) body: AcceptApplicationBody) {
    return this.applications.accept(access, user, p.applicationId, body);
  }

  @Post(R.rejectApplication.path)
  @HttpCode(204)
  @RequirePermission('member.applications')
  @Audit('change', APPLICATIONS_AUDIT_BLOCK, { memberParam: 'memberId' })
  async reject(@CurrentUser() user: AccessUser, @Param(new Zod(applicationParamsSchema)) p: ApplicationParams, @Body(new Zod(rejectApplicationBodySchema)) body: RejectApplicationBody): Promise<void> {
    await this.applications.reject(user, p.applicationId, body.reason);
  }

  @Post(R.resendConfirmation.path)
  @HttpCode(204)
  @RequirePermission('member.applications')
  async resend(@Param(new Zod(applicationParamsSchema)) p: ApplicationParams): Promise<void> {
    await this.applications.resend(p.applicationId);
  }
}
