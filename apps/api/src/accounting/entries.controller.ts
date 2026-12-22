import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query } from '@nestjs/common';
import {
  accountingNavCountsResponseSchema,
  accountingOptionsResponseSchema,
  accountingReportQuerySchema,
  API_ROUTES,
  createdResponseSchema,
  createEntryBodySchema,
  createFromReceiptBodySchema,
  entriesQuerySchema,
  entriesResponseSchema,
  entryDetailsResponseSchema,
  idSchema,
  linkReceiptBodySchema,
  reverseEntryBodySchema,
  updateEntryBodySchema,
  type AccountingReportQuery,
  type CreateEntryBody,
  type CreateFromReceiptBody,
  type EntriesQuery,
  type LinkReceiptBody,
  type ReverseEntryBody,
  type UpdateEntryBody,
} from '@vm-web/shared';
import type { AccessContext } from '../access/access-context';
import type { AccessUser } from '../access/access.repository';
import { CurrentAccess, CurrentUser, RequireMember, RequirePermission } from '../access/decorators';
import { ResponseSchema } from '../common/validation/zod-response.interceptor';
import { ZodValidationPipe as Zod } from '../common/validation/zod-validation.pipe';
import { EntriesService } from './entries.service';

const R = API_ROUTES.accounting;
const OF_ENTRY = { ensembleFrom: { resolver: 'accounting-entry', from: 'param:entryId' } } as const;
const OF_ACCOUNT = { ensembleFrom: { resolver: 'accounting-account', from: 'body:accountId' } } as const;

@Controller(R.base)
export class EntriesController {
  constructor(@Inject(EntriesService) private readonly entries: EntriesService) {}

  @RequireMember()
  @Get(R.navCounts.path)
  @ResponseSchema(accountingNavCountsResponseSchema)
  navCounts(@CurrentAccess() access: AccessContext) {
    return this.entries.navCounts(access);
  }

  @RequireMember()
  @Get(R.options.path)
  @ResponseSchema(accountingOptionsResponseSchema)
  options(@CurrentAccess() access: AccessContext) {
    return this.entries.options(access);
  }

  @RequireMember()
  @Get(R.entries.path)
  @ResponseSchema(entriesResponseSchema)
  list(@CurrentAccess() access: AccessContext, @Query(new Zod(entriesQuerySchema)) query: EntriesQuery) {
    return this.entries.list(access, query);
  }

  @RequireMember()
  @Get(R.journalExport.path)
  journal(@CurrentAccess() access: AccessContext, @Query(new Zod(accountingReportQuerySchema)) query: AccountingReportQuery) {
    return this.entries.journalFile(access, query);
  }

  @RequireMember()
  @Get(R.entryDetails.path)
  @ResponseSchema(entryDetailsResponseSchema)
  details(@CurrentAccess() access: AccessContext, @Param('entryId', new Zod(idSchema)) entryId: string) {
    return this.entries.details(access, entryId);
  }

  @RequirePermission('accounting.book', OF_ACCOUNT)
  @Post(R.createEntry.path)
  @ResponseSchema(createdResponseSchema)
  create(@CurrentAccess() access: AccessContext, @CurrentUser() user: AccessUser, @Body(new Zod(createEntryBodySchema)) body: CreateEntryBody) {
    return this.entries.create(access, user, body);
  }

  @RequirePermission('accounting.book', OF_ACCOUNT)
  @Post(R.createFromReceipt.path)
  @ResponseSchema(createdResponseSchema)
  createFromReceipt(
    @CurrentAccess() access: AccessContext,
    @CurrentUser() user: AccessUser,
    @Param('receiptId', new Zod(idSchema)) receiptId: string,
    @Body(new Zod(createFromReceiptBodySchema)) body: CreateFromReceiptBody,
  ) {
    return this.entries.createFromReceipt(access, user, receiptId, body.accountId);
  }

  @RequirePermission('accounting.book', OF_ENTRY)
  @Post(R.updateEntry.path)
  @HttpCode(204)
  update(@CurrentAccess() access: AccessContext, @CurrentUser() user: AccessUser, @Param('entryId', new Zod(idSchema)) entryId: string, @Body(new Zod(updateEntryBodySchema)) body: UpdateEntryBody) {
    return this.entries.update(access, user, entryId, body);
  }

  @RequirePermission('accounting.book', OF_ENTRY)
  @Post(R.deleteEntry.path)
  @HttpCode(204)
  remove(@CurrentAccess() access: AccessContext, @CurrentUser() user: AccessUser, @Param('entryId', new Zod(idSchema)) entryId: string) {
    return this.entries.remove(access, user, entryId);
  }

  @RequirePermission('accounting.book', OF_ENTRY)
  @Post(R.postEntry.path)
  @HttpCode(204)
  post(@CurrentAccess() access: AccessContext, @CurrentUser() user: AccessUser, @Param('entryId', new Zod(idSchema)) entryId: string) {
    return this.entries.post(access, user, entryId);
  }

  @RequirePermission('accounting.book', OF_ENTRY)
  @Post(R.reverseEntry.path)
  @ResponseSchema(createdResponseSchema)
  reverse(@CurrentAccess() access: AccessContext, @CurrentUser() user: AccessUser, @Param('entryId', new Zod(idSchema)) entryId: string, @Body(new Zod(reverseEntryBodySchema)) body: ReverseEntryBody) {
    return this.entries.reverse(access, user, entryId, body);
  }

  @RequirePermission('accounting.book', OF_ENTRY)
  @Post(R.linkReceipt.path)
  @HttpCode(204)
  linkReceipt(@CurrentAccess() access: AccessContext, @CurrentUser() user: AccessUser, @Param('entryId', new Zod(idSchema)) entryId: string, @Body(new Zod(linkReceiptBodySchema)) body: LinkReceiptBody) {
    return this.entries.linkReceipt(access, user, entryId, body.receiptId);
  }

  @RequirePermission('accounting.book', OF_ENTRY)
  @Post(R.unlinkReceipt.path)
  @HttpCode(204)
  unlinkReceipt(@CurrentAccess() access: AccessContext, @CurrentUser() user: AccessUser, @Param('entryId', new Zod(idSchema)) entryId: string, @Body(new Zod(linkReceiptBodySchema)) body: LinkReceiptBody) {
    return this.entries.unlinkReceipt(access, user, entryId, body.receiptId);
  }
}
