import { Controller, Get, Inject, Query, StreamableFile } from '@nestjs/common';
import { API_ROUTES, auditFilterOptionsResponseSchema, auditListResponseSchema, auditQuerySchema, type AuditQuery } from '@vm-web/shared';
import { RequireAdmin } from '../access/decorators';
import { ResponseSchema } from '../common/validation/zod-response.interceptor';
import { ZodValidationPipe as Zod } from '../common/validation/zod-validation.pipe';
import { AuditViewService } from './audit-view.service';

const R = API_ROUTES.audit;

@RequireAdmin()
@Controller(R.base)
export class AuditController {
  constructor(@Inject(AuditViewService) private readonly auditView: AuditViewService) {}

  @Get(R.entries.path)
  @ResponseSchema(auditListResponseSchema)
  entries(@Query(new Zod(auditQuerySchema)) query: AuditQuery) {
    return this.auditView.entries(query);
  }

  @Get(R.filterOptions.path)
  @ResponseSchema(auditFilterOptionsResponseSchema)
  filterOptions() {
    return this.auditView.filterOptions();
  }

  @Get(R.export.path)
  export(@Query(new Zod(auditQuerySchema)) query: AuditQuery): Promise<StreamableFile> {
    return this.auditView.export(query);
  }
}
