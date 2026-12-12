import { Controller, Get, HttpCode, Inject, Param, Post, Query } from '@nestjs/common';
import { API_ROUTES, archiveParamsSchema, archiveQuerySchema, archiveResponseSchema, type ArchiveParams, type ArchiveQuery } from '@vm-web/shared';
import type { AccessContext } from '../access/access-context';
import { CurrentAccess, RequireMember, RequirePermission } from '../access/decorators';
import { ResponseSchema } from '../common/validation/zod-response.interceptor';
import { ZodValidationPipe as Zod } from '../common/validation/zod-validation.pipe';
import { Audit } from '../members-core/audit/audit.decorator';
import { ArchiveService } from './archive.service';
import { ARCHIVE_AUDIT_BLOCK } from './privacy-audit-blocks';

const R = API_ROUTES.memberArchive;

@Controller(R.base)
export class MemberArchiveController {
  constructor(@Inject(ArchiveService) private readonly archive: ArchiveService) {}

  @Get(R.list.path)
  @RequireMember()
  @ResponseSchema(archiveResponseSchema)
  list(@CurrentAccess() access: AccessContext, @Query(new Zod(archiveQuerySchema)) query: ArchiveQuery) {
    return this.archive.list(access, query);
  }

  @Post(R.reduceNow.path)
  @HttpCode(204)
  @RequirePermission('member.delete', { memberFrom: 'param:memberId' })
  @Audit('change', ARCHIVE_AUDIT_BLOCK, { memberParam: 'memberId' })
  async reduceNow(@Param(new Zod(archiveParamsSchema)) p: ArchiveParams): Promise<void> {
    await this.archive.reduceNow(p.memberId);
  }
}
