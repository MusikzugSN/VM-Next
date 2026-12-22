import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query } from '@nestjs/common';
import {
  accountingYearQuerySchema,
  answerQuestionBodySchema,
  API_ROUTES,
  askQuestionBodySchema,
  cashAuditResponseSchema,
  closeYearBodySchema,
  idSchema,
  setAuditBalanceBodySchema,
  type AccountingYearQuery,
  type AnswerQuestionBody,
  type AskQuestionBody,
  type CloseYearBody,
  type SetAuditBalanceBody,
} from '@vm-web/shared';
import type { AccessContext } from '../access/access-context';
import type { AccessUser } from '../access/access.repository';
import { CurrentAccess, CurrentUser, RequireMember, RequirePermission } from '../access/decorators';
import { ResponseSchema } from '../common/validation/zod-response.interceptor';
import { ZodValidationPipe as Zod } from '../common/validation/zod-validation.pipe';
import { CashAuditService } from './cash-audit.service';

const R = API_ROUTES.accounting;

@Controller(R.base)
export class CashAuditController {
  constructor(@Inject(CashAuditService) private readonly audits: CashAuditService) {}

  @RequireMember()
  @Get(R.audit.path)
  @ResponseSchema(cashAuditResponseSchema)
  overview(@CurrentAccess() access: AccessContext, @Query(new Zod(accountingYearQuerySchema)) query: AccountingYearQuery) {
    return this.audits.overview(access, query.year);
  }

  @RequirePermission('accounting.audit')
  @Get(R.auditExport.path)
  export(@CurrentAccess() access: AccessContext, @Query(new Zod(accountingYearQuerySchema)) query: AccountingYearQuery) {
    return this.audits.export(access, query.year);
  }

  @RequirePermission('accounting.audit')
  @Post(R.setAuditBalance.path)
  @HttpCode(204)
  setBalance(@CurrentAccess() access: AccessContext, @CurrentUser() user: AccessUser, @Body(new Zod(setAuditBalanceBodySchema)) body: SetAuditBalanceBody) {
    return this.audits.setBalance(access, user, body);
  }

  @RequirePermission('accounting.audit')
  @Post(R.askQuestion.path)
  @HttpCode(204)
  ask(@CurrentUser() user: AccessUser, @Body(new Zod(askQuestionBodySchema)) body: AskQuestionBody) {
    return this.audits.ask(user, body);
  }

  @RequireMember()
  @Post(R.answerQuestion.path)
  @HttpCode(204)
  answer(@CurrentAccess() access: AccessContext, @CurrentUser() user: AccessUser, @Param('questionId', new Zod(idSchema)) questionId: string, @Body(new Zod(answerQuestionBodySchema)) body: AnswerQuestionBody) {
    return this.audits.answer(access, user, questionId, body.text);
  }

  @RequirePermission('accounting.audit')
  @Post(R.resolveQuestion.path)
  @HttpCode(204)
  resolve(@Param('questionId', new Zod(idSchema)) questionId: string) {
    return this.audits.resolve(questionId);
  }

  @RequirePermission('accounting.audit')
  @Post(R.finishAudit.path)
  @HttpCode(204)
  finish(@CurrentAccess() access: AccessContext, @CurrentUser() user: AccessUser, @Body(new Zod(closeYearBodySchema)) body: CloseYearBody) {
    return this.audits.finish(access, user, body.year);
  }
}
