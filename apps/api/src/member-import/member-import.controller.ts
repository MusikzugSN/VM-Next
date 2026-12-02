import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query, StreamableFile, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  acceptFamilyBodySchema,
  API_ROUTES,
  importCommitResponseSchema,
  importHistoryResponseSchema,
  importMappingResponseSchema,
  importPreviewQuerySchema,
  importPreviewResponseSchema,
  importRunParamsSchema,
  importUploadQuerySchema,
  importUploadResponseSchema,
  resolveImportRowBodySchema,
  setImportMappingBodySchema,
  type AcceptFamilyBody,
  type ImportPreviewQuery,
  type ImportRunParams,
  type ImportUploadQuery,
  type ResolveImportRowBody,
  type SetImportMappingBody,
} from '@vm-web/shared';
import type { AccessContext } from '../access/access-context';
import type { AccessUser } from '../access/access.repository';
import { CurrentAccess, CurrentUser, RequireMember } from '../access/decorators';
import { ResponseSchema } from '../common/validation/zod-response.interceptor';
import { ZodValidationPipe as Zod } from '../common/validation/zod-validation.pipe';
import { Audit } from '../members-core/audit/audit.decorator';
import { IMPORT_AUDIT_BLOCK } from './member-import.repository';
import { MemberImportService } from './member-import.service';

const R = API_ROUTES.memberImport;
export const IMPORT_FILE_FIELD = 'file';

@RequireMember()
@Controller(R.base)
export class MemberImportController {
  constructor(@Inject(MemberImportService) private readonly imports: MemberImportService) {}

  @Get(R.template.path)
  template(@CurrentAccess() access: AccessContext): Promise<StreamableFile> {
    return this.imports.template(access);
  }

  @Post(R.upload.path)
  @HttpCode(200)
  @UseInterceptors(FileInterceptor(IMPORT_FILE_FIELD))
  @ResponseSchema(importUploadResponseSchema)
  upload(
    @CurrentAccess() access: AccessContext,
    @CurrentUser() user: AccessUser,
    @Query(new Zod(importUploadQuerySchema)) query: ImportUploadQuery,
    @UploadedFile() file: { path: string; originalname: string; size: number } | undefined,
  ) {
    return this.imports.upload(access, user, query.mode, file);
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

  @Post(R.commit.path)
  @HttpCode(200)
  @Audit('change', IMPORT_AUDIT_BLOCK, { memberParam: 'memberId' })
  @ResponseSchema(importCommitResponseSchema)
  commit(@CurrentAccess() access: AccessContext, @CurrentUser() user: AccessUser, @Param(new Zod(importRunParamsSchema)) p: ImportRunParams) {
    return this.imports.commit(access, user, p.runId);
  }

  @Post(R.rollback.path)
  @HttpCode(204)
  @Audit('change', IMPORT_AUDIT_BLOCK, { memberParam: 'memberId' })
  async rollback(@CurrentAccess() access: AccessContext, @CurrentUser() user: AccessUser, @Param(new Zod(importRunParamsSchema)) p: ImportRunParams): Promise<void> {
    await this.imports.rollback(access, user, p.runId);
  }
}
