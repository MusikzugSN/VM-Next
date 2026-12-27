import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query, Res, StreamableFile } from '@nestjs/common';
import type { Response } from 'express';
import {
  API_ROUTES,
  auditListResponseSchema,
  auditQuerySchema,
  changeRequestListSchema,
  confirmAccountPermissionBodySchema,
  createIdpAccountBodySchema,
  dataExportQuerySchema,
  idpInviteResponseSchema,
  linkableAccountsResponseSchema,
  linkAccountBodySchema,
  memberAccountResponseSchema,
  memberConsentsResponseSchema,
  memberParamsSchema,
  recordConsentBodySchema,
  type AuditQuery,
  type ConfirmAccountPermissionBody,
  startIdpAccountResponseSchema,
  type CreateIdpAccountBody,
  type StartIdpAccountResponse,
  type DataExportQuery,
  type LinkAccountBody,
  type MemberParams,
  type RecordConsentBody,
} from '@vm-web/shared';
import type { AccessContext } from '../access/access-context';
import type { AccessUser } from '../access/access.repository';
import { setLoginCookie } from '../access/cookies';
import { CurrentAccess, CurrentSessionId, CurrentUser, RequireAdmin, RequirePermission } from '../access/decorators';
import { ResponseSchema } from '../common/validation/zod-response.interceptor';
import { ZodValidationPipe as Zod } from '../common/validation/zod-validation.pipe';
import { Audit } from '../members-core/audit/audit.decorator';
import { AccountService } from './account.service';
import { AuditViewService } from './audit-view.service';
import { ChangeRequestsService } from './change-requests.service';
import { DataExportService } from './data-export.service';
import { MemberConsentsService } from './member-consents.service';
import { ACCOUNT_AUDIT_BLOCK, CONSENTS_AUDIT_BLOCK, DATA_EXPORT_AUDIT_BLOCK } from './privacy-audit-blocks';

const R = API_ROUTES.members;
const MEMBER = 'param:memberId' as const;
const Read = () => RequirePermission('member.read', { memberFrom: MEMBER });
const Write = () => RequirePermission('member.write', { memberFrom: MEMBER });
const AuditMember = (kind: 'read' | 'change' | 'export', block: string) => Audit(kind, block, { memberParam: 'memberId' });

@Controller(R.base)
export class MemberPrivacyController {
  constructor(
    @Inject(MemberConsentsService) private readonly consents: MemberConsentsService,
    @Inject(AccountService) private readonly accounts: AccountService,
    @Inject(ChangeRequestsService) private readonly changes: ChangeRequestsService,
    @Inject(AuditViewService) private readonly auditView: AuditViewService,
    @Inject(DataExportService) private readonly exports: DataExportService,
  ) {}

  @Get(R.consents.path)
  @Read()
  @ResponseSchema(memberConsentsResponseSchema)
  memberConsents(@Param(new Zod(memberParamsSchema)) p: MemberParams) {
    return this.consents.forMember(p.memberId);
  }

  @Post(R.recordConsent.path)
  @HttpCode(200)
  @Write()
  @AuditMember('change', CONSENTS_AUDIT_BLOCK)
  @ResponseSchema(memberConsentsResponseSchema)
  async recordConsent(@CurrentUser() user: AccessUser, @Param(new Zod(memberParamsSchema)) p: MemberParams, @Body(new Zod(recordConsentBodySchema)) body: RecordConsentBody) {
    await this.consents.record(p.memberId, user.id, body);
    return this.consents.forMember(p.memberId);
  }

  @Get(R.account.path)
  @Read()
  @ResponseSchema(memberAccountResponseSchema)
  account(@CurrentAccess() access: AccessContext, @Param(new Zod(memberParamsSchema)) p: MemberParams) {
    return this.accounts.account(access, p.memberId);
  }

  @Post(R.confirmAccountPermission.path)
  @HttpCode(200)
  @Write()
  @AuditMember('change', CONSENTS_AUDIT_BLOCK)
  @ResponseSchema(memberAccountResponseSchema)
  confirmAccountPermission(
    @CurrentAccess() access: AccessContext,
    @CurrentUser() user: AccessUser,
    @Param(new Zod(memberParamsSchema)) p: MemberParams,
    @Body(new Zod(confirmAccountPermissionBodySchema)) body: ConfirmAccountPermissionBody,
  ) {
    return this.accounts.confirmPermission(access, user.id, p.memberId, body);
  }

  @Post(R.startIdpAccount.path)
  @HttpCode(200)
  @Write()
  @ResponseSchema(startIdpAccountResponseSchema)
  async startIdpAccount(
    @CurrentAccess() access: AccessContext,
    @CurrentUser() user: AccessUser,
    @CurrentSessionId() sessionId: string,
    @Param(new Zod(memberParamsSchema)) p: MemberParams,
    @Body(new Zod(createIdpAccountBodySchema)) body: CreateIdpAccountBody,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StartIdpAccountResponse> {
    const { redirect, state } = await this.accounts.startIdpAccount(access, sessionId, user.id, p.memberId, body);
    setLoginCookie(res, state);
    return { redirect };
  }

  @Post(R.takeIdpInvite.path)
  @HttpCode(200)
  @Write()
  @ResponseSchema(idpInviteResponseSchema)
  takeIdpInvite(@CurrentUser() user: AccessUser, @Param(new Zod(memberParamsSchema)) p: MemberParams) {
    return this.accounts.takeInvite(user.id, p.memberId);
  }

  @Post(R.createIdpAccount.path)
  @HttpCode(200)
  @Write()
  @AuditMember('change', ACCOUNT_AUDIT_BLOCK)
  @ResponseSchema(memberAccountResponseSchema)
  createIdpAccount(@CurrentAccess() access: AccessContext, @Param(new Zod(memberParamsSchema)) p: MemberParams, @Body(new Zod(createIdpAccountBodySchema)) body: CreateIdpAccountBody) {
    return this.accounts.markInvited(access, p.memberId, body);
  }

  @Get(R.linkableAccounts.path)
  @Write()
  @ResponseSchema(linkableAccountsResponseSchema)
  linkableAccounts(@CurrentAccess() access: AccessContext) {
    return this.accounts.linkable(access);
  }

  @Post(R.linkAccount.path)
  @HttpCode(200)
  @Write()
  @AuditMember('change', ACCOUNT_AUDIT_BLOCK)
  @ResponseSchema(memberAccountResponseSchema)
  linkAccount(@CurrentAccess() access: AccessContext, @Param(new Zod(memberParamsSchema)) p: MemberParams, @Body(new Zod(linkAccountBodySchema)) body: LinkAccountBody) {
    return this.accounts.link(access, p.memberId, body.userId);
  }

  @Post(R.unlinkAccount.path)
  @HttpCode(200)
  @Write()
  @AuditMember('change', ACCOUNT_AUDIT_BLOCK)
  @ResponseSchema(memberAccountResponseSchema)
  unlinkAccount(@CurrentAccess() access: AccessContext, @Param(new Zod(memberParamsSchema)) p: MemberParams) {
    return this.accounts.unlink(access, p.memberId);
  }

  @Post(R.lockAccount.path)
  @HttpCode(200)
  @Write()
  @AuditMember('change', ACCOUNT_AUDIT_BLOCK)
  @ResponseSchema(memberAccountResponseSchema)
  lockAccount(@CurrentAccess() access: AccessContext, @Param(new Zod(memberParamsSchema)) p: MemberParams) {
    return this.accounts.lock(access, p.memberId);
  }

  @Get(R.changeRequests.path)
  @Read()
  @ResponseSchema(changeRequestListSchema)
  changeRequests(@CurrentAccess() access: AccessContext, @Param(new Zod(memberParamsSchema)) p: MemberParams) {
    return this.changes.forMemberOf(access, p.memberId);
  }

  @Get(R.audit.path)
  @RequireAdmin()
  @ResponseSchema(auditListResponseSchema)
  audit(@Param(new Zod(memberParamsSchema)) p: MemberParams, @Query(new Zod(auditQuerySchema)) query: AuditQuery) {
    return this.auditView.entries(query, p.memberId);
  }

  @Get(R.dataExport.path)
  @Read()
  @AuditMember('export', DATA_EXPORT_AUDIT_BLOCK)
  dataExport(@CurrentAccess() access: AccessContext, @Param(new Zod(memberParamsSchema)) p: MemberParams, @Query(new Zod(dataExportQuerySchema)) query: DataExportQuery): Promise<StreamableFile> {
    return this.exports.file(p.memberId, query, { criminalRecord: access.has('member.criminal-record-read'), iban: false });
  }
}
