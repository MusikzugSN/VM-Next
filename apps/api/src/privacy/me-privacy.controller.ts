import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query, StreamableFile } from '@nestjs/common';
import {
  API_ROUTES,
  changeRequestListSchema,
  changeRequestParamsSchema,
  createChangeRequestBodySchema,
  dataExportQuerySchema,
  decideMyConsentBodySchema,
  myConsentsResponseSchema,
  myMemberDataResponseSchema,
  setMyIbanBodySchema,
  type ChangeRequestParams,
  type CreateChangeRequestBody,
  type DataExportQuery,
  type DecideMyConsentBody,
  type SetMyIbanBody,
} from '@vm-web/shared';
import type { AccessUser } from '../access/access.repository';
import { CurrentUser, RequireMember } from '../access/decorators';
import { ResponseSchema } from '../common/validation/zod-response.interceptor';
import { ZodValidationPipe as Zod } from '../common/validation/zod-validation.pipe';
import { Audit } from '../members-core/audit/audit.decorator';
import { MeMemberService } from './me-member.service';
import { CHANGE_REQUESTS_AUDIT_BLOCK, CONSENTS_AUDIT_BLOCK, DATA_EXPORT_AUDIT_BLOCK, MASTER_DATA_AUDIT_BLOCK } from './privacy-audit-blocks';

const R = API_ROUTES.me;

@RequireMember()
@Controller(R.base)
export class MePrivacyController {
  constructor(@Inject(MeMemberService) private readonly me: MeMemberService) {}

  @Get(R.memberData.path)
  @ResponseSchema(myMemberDataResponseSchema)
  memberData(@CurrentUser() user: AccessUser) {
    return this.me.memberData(user.id);
  }

  @Post(R.setIban.path)
  @HttpCode(204)
  @Audit('change', MASTER_DATA_AUDIT_BLOCK)
  setIban(@CurrentUser() user: AccessUser, @Body(new Zod(setMyIbanBodySchema)) body: SetMyIbanBody): Promise<void> {
    return this.me.setIban(user.id, body.iban);
  }

  @Get(R.memberConsents.path)
  @ResponseSchema(myConsentsResponseSchema)
  memberConsents(@CurrentUser() user: AccessUser) {
    return this.me.myConsents(user.id);
  }

  @Post(R.decideConsent.path)
  @HttpCode(200)
  @Audit('change', CONSENTS_AUDIT_BLOCK)
  @ResponseSchema(myConsentsResponseSchema)
  decideConsent(@CurrentUser() user: AccessUser, @Body(new Zod(decideMyConsentBodySchema)) body: DecideMyConsentBody) {
    return this.me.decide(user.id, body);
  }

  @Get(R.changeRequests.path)
  @ResponseSchema(changeRequestListSchema)
  changeRequests(@CurrentUser() user: AccessUser) {
    return this.me.changeRequests(user.id);
  }

  @Post(R.createChangeRequest.path)
  @HttpCode(200)
  @Audit('change', CHANGE_REQUESTS_AUDIT_BLOCK)
  @ResponseSchema(changeRequestListSchema)
  createChangeRequest(@CurrentUser() user: AccessUser, @Body(new Zod(createChangeRequestBodySchema)) body: CreateChangeRequestBody) {
    return this.me.createChangeRequest(user.id, body);
  }

  @Post(R.withdrawChangeRequest.path)
  @HttpCode(200)
  @Audit('change', CHANGE_REQUESTS_AUDIT_BLOCK)
  @ResponseSchema(changeRequestListSchema)
  withdrawChangeRequest(@CurrentUser() user: AccessUser, @Param(new Zod(changeRequestParamsSchema)) p: ChangeRequestParams) {
    return this.me.withdraw(user.id, p.requestId);
  }

  @Get(R.dataExport.path)
  @Audit('export', DATA_EXPORT_AUDIT_BLOCK)
  dataExport(@CurrentUser() user: AccessUser, @Query(new Zod(dataExportQuerySchema)) query: DataExportQuery): Promise<StreamableFile> {
    return this.me.dataExport(user.id, query);
  }
}
