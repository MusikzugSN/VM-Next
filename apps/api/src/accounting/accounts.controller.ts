import { Body, Controller, Get, HttpCode, Inject, Param, Post } from '@nestjs/common';
import { accountHistoryResponseSchema, accountsResponseSchema, API_ROUTES, idSchema, saveAccountBodySchema, type SaveAccountBody } from '@vm-web/shared';
import type { AccessContext } from '../access/access-context';
import { CurrentAccess, RequireMember, RequirePermission } from '../access/decorators';
import { ResponseSchema } from '../common/validation/zod-response.interceptor';
import { ZodValidationPipe as Zod } from '../common/validation/zod-validation.pipe';
import { AccountsService } from './accounts.service';

const R = API_ROUTES.accounting;
const OF_ACCOUNT = { ensembleFrom: { resolver: 'accounting-account', from: 'param:accountId' } } as const;

@Controller(R.base)
export class AccountsController {
  constructor(@Inject(AccountsService) private readonly accounts: AccountsService) {}

  @RequireMember()
  @Get(R.accounts.path)
  @ResponseSchema(accountsResponseSchema)
  list(@CurrentAccess() access: AccessContext) {
    return this.accounts.list(access);
  }

  @RequireMember()
  @Get(R.accountHistory.path)
  @ResponseSchema(accountHistoryResponseSchema)
  history(@CurrentAccess() access: AccessContext, @Param('accountId', new Zod(idSchema)) accountId: string) {
    return this.accounts.history(access, accountId);
  }

  @RequirePermission('accounting.book', { ensembleFrom: 'body:ensembleId' })
  @Post(R.createAccount.path)
  @HttpCode(204)
  create(@Body(new Zod(saveAccountBodySchema)) body: SaveAccountBody) {
    return this.accounts.create(body);
  }

  @RequirePermission('accounting.book', OF_ACCOUNT)
  @Post(R.updateAccount.path)
  @HttpCode(204)
  update(@CurrentAccess() access: AccessContext, @Param('accountId', new Zod(idSchema)) accountId: string, @Body(new Zod(saveAccountBodySchema)) body: SaveAccountBody) {
    return this.accounts.update(access, accountId, body);
  }

  @RequirePermission('accounting.book', OF_ACCOUNT)
  @Post(R.archiveAccount.path)
  @HttpCode(204)
  archive(@Param('accountId', new Zod(idSchema)) accountId: string) {
    return this.accounts.archive(accountId);
  }

  @RequirePermission('accounting.book', OF_ACCOUNT)
  @Post(R.restoreAccount.path)
  @HttpCode(204)
  restore(@Param('accountId', new Zod(idSchema)) accountId: string) {
    return this.accounts.restore(accountId);
  }
}
