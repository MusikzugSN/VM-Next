import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query } from '@nestjs/common';
import {
  acceptFamilyBodySchema,
  acceptGuardianBodySchema,
  importDefaultsSchema,
  importResultResponseSchema,
  importRollbackBlockersResponseSchema,
  createImportFieldsBodySchema,
  createImportFieldsResponseSchema,
  type CreateImportFieldsBody,
  API_ROUTES,
  importCommitResponseSchema,
  importHistoryResponseSchema,
  importMappingResponseSchema,
  importPreviewQuerySchema,
  importPreviewResponseSchema,
  importRunParamsSchema,
  importUploadBodySchema,
  importUploadResponseSchema,
  resolveImportRowBodySchema,
  setImportMappingBodySchema,
  type AcceptFamilyBody,
  type AcceptGuardianBody,
  type ImportDefaults,
  type ImportPreviewQuery,
  type ImportRunParams,
  type ImportUploadBody,
  type ResolveImportRowBody,
  type SetImportMappingBody,
} from '@vm-web/shared';
import type { AccessContext } from '../access/access-context';
import type { AccessUser } from '../access/access.repository';
import { CurrentAccess, CurrentUser, RequireMember, RequirePermission } from '../access/decorators';
import { MEMBER_FIELDS_AUDIT_BLOCK } from '../member-settings/member-fields.service';
import { ResponseSchema } from '../common/validation/zod-response.interceptor';
import { ZodValidationPipe as Zod } from '../common/validation/zod-validation.pipe';
import { Audit } from '../members-core/audit/audit.decorator';
import { IMPORT_AUDIT_BLOCK } from './member-import.repository';
import { MemberImportService } from './member-import.service';

const R = API_ROUTES.memberImport;

@RequireMember()
@Controller(R.base)
export class MemberImportController {
  constructor(@Inject(MemberImportService) private readonly imports: MemberImportService) {}

  @Post(R.upload.path)
  @HttpCode(200)
  @ResponseSchema(importUploadResponseSchema)
  upload(@CurrentAccess() access: AccessContext, @CurrentUser() user: AccessUser, @Body(new Zod(importUploadBodySchema)) body: ImportUploadBody) {
    return this.imports.upload(access, user, body);
  }

  @Get(R.history.path)
  @ResponseSchema(importHistoryResponseSchema)
  history(@CurrentAccess() access: AccessContext) {
    return this.imports.history(access);
  }

  @Get(R.mapping.path)
  @ResponseSchema(importMappingResponseSchema)
  mapping(@CurrentAccess() access: AccessContext, @CurrentUser() user: AccessUser, @Param(new Zod(importRunParamsSchema)) p: ImportRunParams) {
    return this.imports.mapping(access, user, p.runId);
  }

  @RequirePermission('member.settings')
  @Post(R.createFields.path)
  @HttpCode(200)
  @Audit('change', MEMBER_FIELDS_AUDIT_BLOCK)
  @ResponseSchema(createImportFieldsResponseSchema)
  createFields(@CurrentAccess() access: AccessContext, @CurrentUser() user: AccessUser, @Param(new Zod(importRunParamsSchema)) p: ImportRunParams, @Body(new Zod(createImportFieldsBodySchema)) body: CreateImportFieldsBody) {
    return this.imports.createFields(access, user, p.runId, body);
  }

  @Post(R.setMapping.path)
  @HttpCode(200)
  @ResponseSchema(importPreviewResponseSchema)
  setMapping(@CurrentAccess() access: AccessContext, @CurrentUser() user: AccessUser, @Param(new Zod(importRunParamsSchema)) p: ImportRunParams, @Body(new Zod(setImportMappingBodySchema)) body: SetImportMappingBody) {
    return this.imports.setMapping(access, user, p.runId, body);
  }

  @Get(R.preview.path)
  @ResponseSchema(importPreviewResponseSchema)
  preview(@CurrentAccess() access: AccessContext, @CurrentUser() user: AccessUser, @Param(new Zod(importRunParamsSchema)) p: ImportRunParams, @Query(new Zod(importPreviewQuerySchema)) query: ImportPreviewQuery) {
    return this.imports.preview(access, user, p.runId, query);
  }

  @Post(R.resolveRow.path)
  @HttpCode(200)
  @ResponseSchema(importPreviewResponseSchema)
  resolveRow(@CurrentAccess() access: AccessContext, @CurrentUser() user: AccessUser, @Param(new Zod(importRunParamsSchema)) p: ImportRunParams, @Body(new Zod(resolveImportRowBodySchema)) body: ResolveImportRowBody) {
    return this.imports.resolveRow(access, user, p.runId, body);
  }

  @Post(R.acceptFamily.path)
  @HttpCode(200)
  @ResponseSchema(importPreviewResponseSchema)
  acceptFamily(@CurrentAccess() access: AccessContext, @CurrentUser() user: AccessUser, @Param(new Zod(importRunParamsSchema)) p: ImportRunParams, @Body(new Zod(acceptFamilyBodySchema)) body: AcceptFamilyBody) {
    return this.imports.acceptFamily(access, user, p.runId, body.familyKey, body.accept);
  }

  @Post(R.acceptGuardian.path)
  @HttpCode(200)
  @ResponseSchema(importPreviewResponseSchema)
  acceptGuardian(@CurrentAccess() access: AccessContext, @CurrentUser() user: AccessUser, @Param(new Zod(importRunParamsSchema)) p: ImportRunParams, @Body(new Zod(acceptGuardianBodySchema)) body: AcceptGuardianBody) {
    return this.imports.acceptGuardian(access, user, p.runId, body);
  }

  @Post(R.setDefaults.path)
  @HttpCode(200)
  @ResponseSchema(importPreviewResponseSchema)
  setDefaults(@CurrentAccess() access: AccessContext, @CurrentUser() user: AccessUser, @Param(new Zod(importRunParamsSchema)) p: ImportRunParams, @Body(new Zod(importDefaultsSchema)) body: ImportDefaults) {
    return this.imports.setDefaults(access, user, p.runId, body);
  }

  @Get(R.result.path)
  @ResponseSchema(importResultResponseSchema)
  result(@CurrentAccess() access: AccessContext, @CurrentUser() user: AccessUser, @Param(new Zod(importRunParamsSchema)) p: ImportRunParams) {
    return this.imports.result(access, user, p.runId);
  }

  @Get(R.rollbackBlockers.path)
  @ResponseSchema(importRollbackBlockersResponseSchema)
  rollbackBlockers(@CurrentAccess() access: AccessContext, @CurrentUser() user: AccessUser, @Param(new Zod(importRunParamsSchema)) p: ImportRunParams) {
    return this.imports.rollbackBlockers(access, user, p.runId);
  }

  @Post(R.commit.path)
  @HttpCode(200)
  @Audit('change', IMPORT_AUDIT_BLOCK)
  @ResponseSchema(importCommitResponseSchema)
  commit(@CurrentAccess() access: AccessContext, @CurrentUser() user: AccessUser, @Param(new Zod(importRunParamsSchema)) p: ImportRunParams) {
    return this.imports.commit(access, user, p.runId);
  }

  @Post(R.rollback.path)
  @HttpCode(204)
  @Audit('change', IMPORT_AUDIT_BLOCK)
  async rollback(@CurrentAccess() access: AccessContext, @CurrentUser() user: AccessUser, @Param(new Zod(importRunParamsSchema)) p: ImportRunParams): Promise<void> {
    await this.imports.rollback(access, user, p.runId);
  }
}
