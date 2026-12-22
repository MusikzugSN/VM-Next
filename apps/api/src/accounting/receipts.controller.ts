import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query, UploadedFiles, UseInterceptors } from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import {
  API_ROUTES,
  idSchema,
  ownReceiptBodySchema,
  RECEIPT_FILE_FIELD,
  RECEIPT_MAX_FILES,
  receiptFileQuerySchema,
  receiptsQuerySchema,
  receiptsResponseSchema,
  uploadReceiptsQuerySchema,
  uploadReceiptsResponseSchema,
  type OwnReceiptBody,
  type ReceiptFileQuery,
  type ReceiptsQuery,
  type UploadReceiptsQuery,
} from '@vm-web/shared';
import type { AccessContext } from '../access/access-context';
import type { AccessUser } from '../access/access.repository';
import { CurrentAccess, CurrentUser, RequireMember, RequirePermission } from '../access/decorators';
import { ResponseSchema } from '../common/validation/zod-response.interceptor';
import { ZodValidationPipe as Zod } from '../common/validation/zod-validation.pipe';
import type { UploadedFileInfo } from '../uploads/uploads.service';
import { ReceiptsService } from './receipts.service';

const R = API_ROUTES.accounting;

@Controller(R.base)
export class ReceiptsController {
  constructor(@Inject(ReceiptsService) private readonly receipts: ReceiptsService) {}

  @RequireMember()
  @Get(R.receipts.path)
  @ResponseSchema(receiptsResponseSchema)
  list(@CurrentAccess() access: AccessContext, @Query(new Zod(receiptsQuerySchema)) query: ReceiptsQuery) {
    return this.receipts.list(access, query);
  }

  @RequireMember()
  @Get(R.receiptFile.path)
  file(@CurrentAccess() access: AccessContext, @Param('receiptId', new Zod(idSchema)) receiptId: string, @Query(new Zod(receiptFileQuerySchema)) query: ReceiptFileQuery) {
    return this.receipts.file(access, receiptId, query.download ?? false);
  }

  @RequirePermission('accounting.receipts', { ensembleFrom: 'query:ensembleId' })
  @Post(R.uploadReceipts.path)
  @UseInterceptors(FilesInterceptor(RECEIPT_FILE_FIELD, RECEIPT_MAX_FILES))
  @ResponseSchema(uploadReceiptsResponseSchema)
  upload(@CurrentUser() user: AccessUser, @Query(new Zod(uploadReceiptsQuerySchema)) query: UploadReceiptsQuery, @UploadedFiles() files: UploadedFileInfo[] | undefined) {
    return this.receipts.upload(user, query.ensembleId, files ?? []);
  }

  @RequirePermission('accounting.receipts', { ensembleFrom: 'body:ensembleId' })
  @Post(R.createOwnReceipt.path)
  @ResponseSchema(uploadReceiptsResponseSchema)
  createOwn(@CurrentAccess() access: AccessContext, @CurrentUser() user: AccessUser, @Body(new Zod(ownReceiptBodySchema)) body: OwnReceiptBody) {
    return this.receipts.createOwn(access, user, body);
  }

  @RequireMember()
  @Post(R.deleteReceipt.path)
  @HttpCode(204)
  remove(@CurrentAccess() access: AccessContext, @Param('receiptId', new Zod(idSchema)) receiptId: string) {
    return this.receipts.remove(access, receiptId);
  }
}
