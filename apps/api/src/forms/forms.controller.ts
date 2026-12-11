import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query, StreamableFile } from '@nestjs/common';
import {
  API_ROUTES,
  formBatchParamsSchema,
  formCodeParamsSchema,
  formLookupQuerySchema,
  formLookupResponseSchema,
  formBatchCheckBodySchema,
  formBatchCheckResponseSchema,
  type FormBatchCheckBody,
  formsOverviewResponseSchema,
  invalidateFormBodySchema,
  invalidateFormResponseSchema,
  issueBatchBodySchema,
  issueBatchResponseSchema,
  recordPaperBodySchema,
  type FormBatchParams,
  type FormCodeParams,
  type FormLookupQuery,
  type InvalidateFormBody,
  type IssueBatchBody,
  type RecordPaperBody,
} from '@vm-web/shared';
import type { AccessContext } from '../access/access-context';
import type { AccessUser } from '../access/access.repository';
import { CurrentAccess, CurrentUser, RequireMember } from '../access/decorators';
import { ResponseSchema } from '../common/validation/zod-response.interceptor';
import { ZodValidationPipe as Zod } from '../common/validation/zod-validation.pipe';
import { Audit } from '../members-core/audit/audit.decorator';
import { FormsService } from './forms.service';

const R = API_ROUTES.forms;
export const FORMS_AUDIT_BLOCK = 'forms';

@RequireMember()
@Controller(R.base)
export class FormsController {
  constructor(@Inject(FormsService) private readonly forms: FormsService) {}

  @Get(R.overview.path)
  @ResponseSchema(formsOverviewResponseSchema)
  overview(@CurrentAccess() access: AccessContext) {
    return this.forms.overview(access);
  }

  @Post(R.checkBatch.path)
  @HttpCode(200)
  @ResponseSchema(formBatchCheckResponseSchema)
  checkBatch(@CurrentAccess() access: AccessContext, @Body(new Zod(formBatchCheckBodySchema)) body: FormBatchCheckBody) {
    return this.forms.checkBatch(access, body.memberIds);
  }

  @Post(R.issueBatch.path)
  @HttpCode(200)
  @Audit('export', FORMS_AUDIT_BLOCK, { memberParam: 'memberId' })
  @ResponseSchema(issueBatchResponseSchema)
  issueBatch(@CurrentAccess() access: AccessContext, @CurrentUser() user: AccessUser, @Body(new Zod(issueBatchBodySchema)) body: IssueBatchBody) {
    return this.forms.issue(access, user, body);
  }

  @Get(R.batchPdf.path)
  batchPdf(@CurrentAccess() access: AccessContext, @Param(new Zod(formBatchParamsSchema)) p: FormBatchParams): Promise<StreamableFile> {
    return this.forms.batchPdf(access, p.batchId);
  }

  @Get(R.blankApplication.path)
  blankApplication(@CurrentAccess() access: AccessContext): Promise<StreamableFile> {
    return this.forms.blankApplication(access);
  }

  @Get(R.privacyNotice.path)
  privacyNotice(@CurrentAccess() access: AccessContext): Promise<StreamableFile> {
    return this.forms.privacyNotice(access);
  }

  @Get(R.lookup.path)
  @ResponseSchema(formLookupResponseSchema)
  lookup(@CurrentAccess() access: AccessContext, @Query(new Zod(formLookupQuerySchema)) query: FormLookupQuery) {
    return this.forms.lookup(access, query.code);
  }

  @Post(R.recordPaper.path)
  @HttpCode(200)
  @Audit('change', 'consents', { memberParam: 'memberId' })
  @ResponseSchema(formLookupResponseSchema)
  recordPaper(@CurrentAccess() access: AccessContext, @CurrentUser() user: AccessUser, @Param(new Zod(formCodeParamsSchema)) p: FormCodeParams, @Body(new Zod(recordPaperBodySchema)) body: RecordPaperBody) {
    return this.forms.recordPaper(access, user, p.code, body);
  }

  @Post(R.invalidate.path)
  @HttpCode(200)
  @Audit('change', FORMS_AUDIT_BLOCK, { memberParam: 'memberId' })
  @ResponseSchema(invalidateFormResponseSchema)
  invalidate(@CurrentAccess() access: AccessContext, @CurrentUser() user: AccessUser, @Param(new Zod(formCodeParamsSchema)) p: FormCodeParams, @Body(new Zod(invalidateFormBodySchema)) body: InvalidateFormBody) {
    return this.forms.invalidate(access, user, p.code, body.reissue);
  }
}
