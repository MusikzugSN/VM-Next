import { Body, Controller, Get, HttpCode, Inject, Ip, Param, Post, StreamableFile } from '@nestjs/common';
import {
  API_ROUTES,
  mailHistoryResponseSchema,
  mailingFilterOptionsResponseSchema,
  mailTemplateParamsSchema,
  mailTemplatesResponseSchema,
  recipientListParamsSchema,
  recipientListsResponseSchema,
  resolvedRecipientsResponseSchema,
  resolveRecipientsBodySchema,
  saveMailTemplateBodySchema,
  saveRecipientListBodySchema,
  sendMailBodySchema,
  sendMailResponseSchema,
  testMailBodySchema,
  testMailResponseSchema,
  unsubscribeBodySchema,
  unsubscribeResponseSchema,
  type MailTemplateParams,
  type RecipientListParams,
  type ResolveRecipientsBody,
  type SaveMailTemplateBody,
  type SaveRecipientListBody,
  type SendMailBody,
  type TestMailBody,
  type UnsubscribeBody,
} from '@vm-web/shared';
import type { AccessContext } from '../access/access-context';
import type { AccessUser } from '../access/access.repository';
import { CurrentAccess, CurrentUser, Public, RequireMember } from '../access/decorators';
import { ResponseSchema } from '../common/validation/zod-response.interceptor';
import { ZodValidationPipe as Zod } from '../common/validation/zod-validation.pipe';
import { Audit } from '../members-core/audit/audit.decorator';
import { MAILING_AUDIT_BLOCK, MailingService } from './mailing.service';
import { UnsubscribeLimiter } from './unsubscribe-limiter';

const R = API_ROUTES.mailing;

@Controller(R.base)
export class MailingController {
  constructor(
    @Inject(MailingService) private readonly mailing: MailingService,
    @Inject(UnsubscribeLimiter) private readonly limiter: UnsubscribeLimiter,
  ) {}

  @Get(R.filterOptions.path)
  @RequireMember()
  @ResponseSchema(mailingFilterOptionsResponseSchema)
  filterOptions(@CurrentAccess() access: AccessContext) {
    return this.mailing.filterOptions(access);
  }

  @Post(R.resolve.path)
  @HttpCode(200)
  @RequireMember()
  @Audit('read', MAILING_AUDIT_BLOCK)
  @ResponseSchema(resolvedRecipientsResponseSchema)
  resolve(@CurrentAccess() access: AccessContext, @Body(new Zod(resolveRecipientsBodySchema)) body: ResolveRecipientsBody) {
    return this.mailing.resolve(access, body.filter, body.necessary);
  }

  @Post(R.exportRecipients.path)
  @HttpCode(200)
  @RequireMember()
  @Audit('export', MAILING_AUDIT_BLOCK)
  exportRecipients(@CurrentAccess() access: AccessContext, @Body(new Zod(resolveRecipientsBodySchema)) body: ResolveRecipientsBody): Promise<StreamableFile> {
    return this.mailing.exportRecipients(access, body.filter, body.necessary);
  }

  @Get(R.lists.path)
  @RequireMember()
  @ResponseSchema(recipientListsResponseSchema)
  lists(@CurrentAccess() access: AccessContext) {
    return this.mailing.lists(access);
  }

  @Post(R.saveList.path)
  @HttpCode(200)
  @RequireMember()
  @ResponseSchema(recipientListsResponseSchema)
  saveList(@CurrentAccess() access: AccessContext, @CurrentUser() user: AccessUser, @Body(new Zod(saveRecipientListBodySchema)) body: SaveRecipientListBody) {
    return this.mailing.saveList(access, user, body.name, body.filter);
  }

  @Post(R.deleteList.path)
  @HttpCode(200)
  @RequireMember()
  @ResponseSchema(recipientListsResponseSchema)
  deleteList(@CurrentAccess() access: AccessContext, @Param(new Zod(recipientListParamsSchema)) p: RecipientListParams) {
    return this.mailing.deleteList(access, p.listId);
  }

  @Get(R.templates.path)
  @RequireMember()
  @ResponseSchema(mailTemplatesResponseSchema)
  templates(@CurrentAccess() access: AccessContext) {
    return this.mailing.templates(access);
  }

  @Post(R.saveTemplate.path)
  @HttpCode(200)
  @RequireMember()
  @ResponseSchema(mailTemplatesResponseSchema)
  saveTemplate(@CurrentAccess() access: AccessContext, @CurrentUser() user: AccessUser, @Body(new Zod(saveMailTemplateBodySchema)) body: SaveMailTemplateBody) {
    return this.mailing.saveTemplate(access, user, body);
  }

  @Post(R.deleteTemplate.path)
  @HttpCode(200)
  @RequireMember()
  @ResponseSchema(mailTemplatesResponseSchema)
  deleteTemplate(@CurrentAccess() access: AccessContext, @Param(new Zod(mailTemplateParamsSchema)) p: MailTemplateParams) {
    return this.mailing.deleteTemplate(access, p.templateId);
  }

  @Post(R.send.path)
  @HttpCode(200)
  @RequireMember()
  @Audit('mail', MAILING_AUDIT_BLOCK)
  @ResponseSchema(sendMailResponseSchema)
  send(@CurrentAccess() access: AccessContext, @CurrentUser() user: AccessUser, @Body(new Zod(sendMailBodySchema)) body: SendMailBody) {
    return this.mailing.send(access, user, body);
  }

  @Post(R.test.path)
  @HttpCode(200)
  @RequireMember()
  @ResponseSchema(testMailResponseSchema)
  test(@CurrentAccess() access: AccessContext, @CurrentUser() user: AccessUser, @Body(new Zod(testMailBodySchema)) body: TestMailBody) {
    return this.mailing.test(user, access, body);
  }

  @Get(R.history.path)
  @RequireMember()
  @ResponseSchema(mailHistoryResponseSchema)
  history(@CurrentAccess() access: AccessContext) {
    return this.mailing.history(access);
  }

  @Post(R.unsubscribe.path)
  @HttpCode(200)
  @Public()
  @ResponseSchema(unsubscribeResponseSchema)
  async unsubscribe(@Ip() ip: string, @Body(new Zod(unsubscribeBodySchema)) body: UnsubscribeBody) {
    await this.limiter.hit(ip);
    return this.mailing.unsubscribe(body.token);
  }
}
