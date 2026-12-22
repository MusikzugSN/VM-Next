import { Body, Controller, Get, HttpCode, Inject, Post, Query } from '@nestjs/common';
import {
  accountingOverviewResponseSchema,
  accountingReportExportQuerySchema,
  accountingReportQuerySchema,
  accountingReportResponseSchema,
  accountingYearQuerySchema,
  API_ROUTES,
  closeMonthBodySchema,
  closeYearBodySchema,
  closingResponseSchema,
  type AccountingReportExportQuery,
  type AccountingReportQuery,
  type AccountingYearQuery,
  type CloseMonthBody,
  type CloseYearBody,
} from '@vm-web/shared';
import type { AccessContext } from '../access/access-context';
import type { AccessUser } from '../access/access.repository';
import { CurrentAccess, CurrentUser, RequireMember, RequirePermission } from '../access/decorators';
import { ResponseSchema } from '../common/validation/zod-response.interceptor';
import { ZodValidationPipe as Zod } from '../common/validation/zod-validation.pipe';
import { AccountingReportService } from './accounting-report.service';
import { ClosingService } from './closing.service';

const R = API_ROUTES.accounting;

@Controller(R.base)
export class ClosingController {
  constructor(
    @Inject(ClosingService) private readonly closing: ClosingService,
    @Inject(AccountingReportService) private readonly reports: AccountingReportService,
  ) {}

  @RequireMember()
  @Get(R.overview.path)
  @ResponseSchema(accountingOverviewResponseSchema)
  overview(@CurrentAccess() access: AccessContext) {
    return this.reports.overview(access);
  }

  @RequireMember()
  @Get(R.report.path)
  @ResponseSchema(accountingReportResponseSchema)
  report(@CurrentAccess() access: AccessContext, @Query(new Zod(accountingReportQuerySchema)) query: AccountingReportQuery) {
    return this.reports.report(access, query);
  }

  @RequireMember()
  @Get(R.reportExport.path)
  export(@CurrentAccess() access: AccessContext, @Query(new Zod(accountingReportExportQuerySchema)) query: AccountingReportExportQuery) {
    return this.reports.export(access, query);
  }

  @RequirePermission(['accounting.close', 'accounting.audit'])
  @Get(R.closing.path)
  @ResponseSchema(closingResponseSchema)
  closingOf(@CurrentAccess() access: AccessContext, @Query(new Zod(accountingYearQuerySchema)) query: AccountingYearQuery) {
    return this.closing.overview(access, query.year);
  }

  @RequirePermission('accounting.close')
  @Post(R.closeMonth.path)
  @HttpCode(204)
  closeMonth(@CurrentUser() user: AccessUser, @Body(new Zod(closeMonthBodySchema)) body: CloseMonthBody) {
    return this.closing.closeMonth(user, body);
  }

  @RequirePermission('accounting.close')
  @Post(R.closeYear.path)
  @HttpCode(204)
  closeYear(@CurrentUser() user: AccessUser, @Body(new Zod(closeYearBodySchema)) body: CloseYearBody) {
    return this.closing.closeYear(user, body.year);
  }
}
