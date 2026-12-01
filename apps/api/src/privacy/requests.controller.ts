import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query } from '@nestjs/common';
import {
  API_ROUTES,
  changeRequestParamsSchema,
  changeRequestSchema,
  rejectChangeRequestBodySchema,
  requestsInboxQuerySchema,
  requestsInboxResponseSchema,
  type ChangeRequestParams,
  type RejectChangeRequestBody,
  type RequestsInboxQuery,
} from '@vm-web/shared';
import type { AccessContext } from '../access/access-context';
import type { AccessUser } from '../access/access.repository';
import { CurrentAccess, CurrentUser, RequireMember } from '../access/decorators';
import { ResponseSchema } from '../common/validation/zod-response.interceptor';
import { ZodValidationPipe as Zod } from '../common/validation/zod-validation.pipe';
import { Audit } from '../members-core/audit/audit.decorator';
import { ChangeRequestsService } from './change-requests.service';
import { CHANGE_REQUESTS_AUDIT_BLOCK } from './privacy-audit-blocks';

const R = API_ROUTES.requests;

@RequireMember()
@Controller(R.base)
export class RequestsController {
  constructor(@Inject(ChangeRequestsService) private readonly changes: ChangeRequestsService) {}

  @Get(R.inbox.path)
  @ResponseSchema(requestsInboxResponseSchema)
  inbox(@CurrentAccess() access: AccessContext, @Query(new Zod(requestsInboxQuerySchema)) query: RequestsInboxQuery) {
    return this.changes.inbox(access, query);
  }

  @Get(R.change.path)
  @ResponseSchema(changeRequestSchema)
  change(@CurrentAccess() access: AccessContext, @Param(new Zod(changeRequestParamsSchema)) p: ChangeRequestParams) {
    return this.changes.detail(access, p.requestId);
  }

  @Post(R.applyChange.path)
  @HttpCode(200)
  @Audit('change', CHANGE_REQUESTS_AUDIT_BLOCK, { memberParam: 'memberId' })
  @ResponseSchema(changeRequestSchema)
  applyChange(@CurrentAccess() access: AccessContext, @CurrentUser() user: AccessUser, @Param(new Zod(changeRequestParamsSchema)) p: ChangeRequestParams) {
    return this.changes.apply(access, user, p.requestId);
  }

  @Post(R.rejectChange.path)
  @HttpCode(200)
  @Audit('change', CHANGE_REQUESTS_AUDIT_BLOCK, { memberParam: 'memberId' })
  @ResponseSchema(changeRequestSchema)
  rejectChange(
    @CurrentAccess() access: AccessContext,
    @CurrentUser() user: AccessUser,
    @Param(new Zod(changeRequestParamsSchema)) p: ChangeRequestParams,
    @Body(new Zod(rejectChangeRequestBodySchema)) body: RejectChangeRequestBody,
  ) {
    return this.changes.reject(access, user, p.requestId, body.reason);
  }
}
