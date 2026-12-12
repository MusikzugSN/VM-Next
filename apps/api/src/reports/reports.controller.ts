import { Controller, Get, Inject, Param, Query, StreamableFile } from '@nestjs/common';
import {
  ageStructureResponseSchema,
  API_ROUTES,
  associationStatsResponseSchema,
  birthdaysResponseSchema,
  dataQualityReportResponseSchema,
  developmentResponseSchema,
  qualificationsReportResponseSchema,
  reportCatalogResponseSchema,
  reportDateQuerySchema,
  reportExportQuerySchema,
  reportParamsSchema,
  reportYearQuerySchema,
  votingListResponseSchema,
  type ReportDateQuery,
  type ReportExportQuery,
  type ReportParams,
  type ReportYearQuery,
} from '@vm-web/shared';
import type { AccessContext } from '../access/access-context';
import { CurrentAccess, RequireMember } from '../access/decorators';
import { ResponseSchema } from '../common/validation/zod-response.interceptor';
import { ZodValidationPipe as Zod } from '../common/validation/zod-validation.pipe';
import { Audit } from '../members-core/audit/audit.decorator';
import { ReportsService } from './reports.service';

const R = API_ROUTES.reports;
export const REPORTS_AUDIT_BLOCK = 'reports';

@RequireMember()
@Controller(R.base)
export class ReportsController {
  constructor(@Inject(ReportsService) private readonly reports: ReportsService) {}

  @Get(R.catalog.path)
  @ResponseSchema(reportCatalogResponseSchema)
  catalog(@CurrentAccess() access: AccessContext) {
    return this.reports.catalog(access);
  }

  @Get(R.associationStats.path)
  @ResponseSchema(associationStatsResponseSchema)
  associationStats(@CurrentAccess() access: AccessContext, @Query(new Zod(reportDateQuerySchema)) query: ReportDateQuery) {
    return this.reports.associationStats(access, query.date);
  }

  @Get(R.development.path)
  @ResponseSchema(developmentResponseSchema)
  development(@CurrentAccess() access: AccessContext, @Query(new Zod(reportYearQuerySchema)) query: ReportYearQuery) {
    return this.reports.development(access, query.year);
  }

  @Get(R.ageStructure.path)
  @ResponseSchema(ageStructureResponseSchema)
  ageStructure(@CurrentAccess() access: AccessContext, @Query(new Zod(reportDateQuerySchema)) query: ReportDateQuery) {
    return this.reports.ageStructure(access, query.date);
  }

  @Get(R.birthdays.path)
  @ResponseSchema(birthdaysResponseSchema)
  birthdays(@CurrentAccess() access: AccessContext, @Query(new Zod(reportYearQuerySchema)) query: ReportYearQuery) {
    return this.reports.birthdays(access, query.year);
  }

  @Get(R.votingList.path)
  @ResponseSchema(votingListResponseSchema)
  votingList(@CurrentAccess() access: AccessContext, @Query(new Zod(reportDateQuerySchema)) query: ReportDateQuery) {
    return this.reports.votingList(access, query.date);
  }

  @Get(R.qualifications.path)
  @ResponseSchema(qualificationsReportResponseSchema)
  qualifications(@CurrentAccess() access: AccessContext, @Query(new Zod(reportDateQuerySchema)) query: ReportDateQuery) {
    return this.reports.qualifications(access, query.date);
  }

  @Get(R.dataQuality.path)
  @ResponseSchema(dataQualityReportResponseSchema)
  dataQuality(@CurrentAccess() access: AccessContext) {
    return this.reports.dataQuality(access);
  }

  @Get(R.export.path)
  @Audit('export', REPORTS_AUDIT_BLOCK)
  export(@CurrentAccess() access: AccessContext, @Param(new Zod(reportParamsSchema)) p: ReportParams, @Query(new Zod(reportExportQuerySchema)) query: ReportExportQuery): Promise<StreamableFile> {
    return this.reports.export(access, p.report, query);
  }
}
