import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query, StreamableFile } from '@nestjs/common';
import {
  API_ROUTES,
  awardHonorsBodySchema,
  decideProposalBodySchema,
  honorsAwardedResponseSchema,
  honorsDueResponseSchema,
  honorsExportQuerySchema,
  honorsProposalsResponseSchema,
  honorYearQuerySchema,
  proposalParamsSchema,
  type AwardHonorsBody,
  type DecideProposalBody,
  type HonorsExportQuery,
  type HonorYearQuery,
  type ProposalParams,
} from '@vm-web/shared';
import type { AccessContext } from '../access/access-context';
import type { AccessUser } from '../access/access.repository';
import { CurrentAccess, CurrentUser, RequireMember } from '../access/decorators';
import { ResponseSchema } from '../common/validation/zod-response.interceptor';
import { ZodValidationPipe as Zod } from '../common/validation/zod-validation.pipe';
import { Audit } from '../members-core/audit/audit.decorator';
import { HonorsService } from './honors.service';

const R = API_ROUTES.honors;
export const HONORS_AUDIT_BLOCK = 'honors';

@RequireMember()
@Controller(R.base)
export class HonorsController {
  constructor(@Inject(HonorsService) private readonly honors: HonorsService) {}

  @Get(R.due.path)
  @ResponseSchema(honorsDueResponseSchema)
  due(@CurrentAccess() access: AccessContext, @Query(new Zod(honorYearQuerySchema)) query: HonorYearQuery) {
    return this.honors.due(access, query.year);
  }

  @Get(R.proposals.path)
  @ResponseSchema(honorsProposalsResponseSchema)
  proposals(@CurrentAccess() access: AccessContext, @Query(new Zod(honorYearQuerySchema)) query: HonorYearQuery) {
    return this.honors.proposals(access, query.year);
  }

  @Post(R.decide.path)
  @HttpCode(200)
  @Audit('change', HONORS_AUDIT_BLOCK, { memberParam: 'memberId' })
  @ResponseSchema(honorsProposalsResponseSchema)
  decide(@CurrentAccess() access: AccessContext, @CurrentUser() user: AccessUser, @Param(new Zod(proposalParamsSchema)) p: ProposalParams, @Body(new Zod(decideProposalBodySchema)) body: DecideProposalBody) {
    return this.honors.decide(access, user, p.proposalId, body);
  }

  @Post(R.award.path)
  @HttpCode(200)
  @Audit('change', HONORS_AUDIT_BLOCK, { memberParam: 'memberId' })
  @ResponseSchema(honorsAwardedResponseSchema)
  award(@CurrentAccess() access: AccessContext, @CurrentUser() user: AccessUser, @Body(new Zod(awardHonorsBodySchema)) body: AwardHonorsBody) {
    return this.honors.award(access, user.id, body);
  }

  @Get(R.awarded.path)
  @ResponseSchema(honorsAwardedResponseSchema)
  awarded(@CurrentAccess() access: AccessContext, @Query(new Zod(honorYearQuerySchema)) query: HonorYearQuery) {
    return this.honors.awarded(access, query.year);
  }

  @Get(R.export.path)
  @Audit('export', HONORS_AUDIT_BLOCK, { memberParam: 'memberId' })
  export(@CurrentAccess() access: AccessContext, @Query(new Zod(honorsExportQuerySchema)) query: HonorsExportQuery): Promise<StreamableFile> {
    return this.honors.export(access, query);
  }
}
