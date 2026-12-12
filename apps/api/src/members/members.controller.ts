import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query } from '@nestjs/common';
import {
  API_ROUTES,
  createMembershipBodySchema,
  memberMembershipResponseSchema,
  memberNavCountsResponseSchema,
  recordTrainingProofBodySchema,
  type CreateMembershipBody,
  type RecordTrainingProofBody,
  changeEnsemblesBodySchema,
  changeStatusBodySchema,
  createdResponseSchema,
  createMemberBodySchema,
  deleteMemberBodySchema,
  duplicateCheckQuerySchema,
  duplicateCheckResponseSchema,
  exitMemberBodySchema,
  exitPreviewQuerySchema,
  exitPreviewResponseSchema,
  guardianInputSchema,
  memberCreateFormResponseSchema,
  memberEnsemblesResponseSchema,
  memberFilterOptionsResponseSchema,
  memberHeaderResponseSchema,
  memberListQuerySchema,
  memberListResponseSchema,
  memberMasterDataResponseSchema,
  updateMasterDataBodySchema,
  type UpdateMasterDataBody,
  memberParamsSchema,
  removeGuardianBodySchema,
  statusHistoryResponseSchema,
  updateEmergencyContactsBodySchema,
  type ChangeEnsemblesBody,
  type ChangeStatusBody,
  type CreateMemberBody,
  type DeleteMemberBody,
  type DuplicateCheckQuery,
  type ExitMemberBody,
  type ExitPreviewQuery,
  type GuardianInput,
  type MemberListIdsQuery,
  memberListIdsQuerySchema,
  memberListIdsResponseSchema,
  type MemberListQuery,
  type MemberParams,
  type RemoveGuardianBody,
  type UpdateEmergencyContactsBody,
} from '@vm-web/shared';
import type { AccessContext } from '../access/access-context';
import type { AccessUser } from '../access/access.repository';
import { CurrentAccess, CurrentUser, RequireMember, RequirePermission } from '../access/decorators';
import { ResponseSchema } from '../common/validation/zod-response.interceptor';
import { ZodValidationPipe as Zod } from '../common/validation/zod-validation.pipe';
import { Audit, type AuditKind } from '../members-core/audit/audit.decorator';
import { ChecksService } from '../checks/checks.service';
import { MembershipsService } from '../memberships/memberships.service';
import { MemberRecordsService } from './member-records.service';
import { MemberStatusService } from './member-status.service';
import { MembersService } from './members.service';

const R = API_ROUTES.members;
const MEMBER = 'param:memberId' as const;
const AuditMember = (kind: AuditKind, block: string) => Audit(kind, block, { memberParam: 'memberId' });
const Read = () => RequirePermission('member.read', { memberFrom: MEMBER });
const Write = () => RequirePermission('member.write', { memberFrom: MEMBER });

@Controller(R.base)
export class MembersController {
  constructor(
    @Inject(MembersService) private readonly members: MembersService,
    @Inject(MemberRecordsService)
    private readonly records: MemberRecordsService,
    @Inject(MemberStatusService) private readonly status: MemberStatusService,
    @Inject(MembershipsService) private readonly memberships: MembershipsService,
    @Inject(ChecksService) private readonly checks: ChecksService,
  ) {}

  @RequireMember()
  @Get(R.navCounts.path)
  @ResponseSchema(memberNavCountsResponseSchema)
  navCounts(@CurrentAccess() access: AccessContext) {
    return this.checks.navCounts(access);
  }

  @Read()
  @Get(R.membership.path)
  @AuditMember('read', 'membership')
  @ResponseSchema(memberMembershipResponseSchema)
  membership(@CurrentAccess() access: AccessContext, @Param(new Zod(memberParamsSchema)) p: MemberParams) {
    return this.memberships.forMember(access, p.memberId);
  }

  @Write()
  @Post(R.createMembership.path)
  @HttpCode(200)
  @AuditMember('change', 'membership')
  @ResponseSchema(memberMembershipResponseSchema)
  createMembership(
    @CurrentAccess() access: AccessContext,
    @CurrentUser() user: AccessUser,
    @Param(new Zod(memberParamsSchema)) p: MemberParams,
    @Body(new Zod(createMembershipBodySchema)) body: CreateMembershipBody,
  ) {
    return this.memberships.createForMember(access, user.id, p.memberId, body);
  }

  @Write()
  @Post(R.recordTrainingProof.path)
  @HttpCode(200)
  @AuditMember('change', 'membership')
  @ResponseSchema(memberMembershipResponseSchema)
  recordTrainingProof(@CurrentAccess() access: AccessContext, @Param(new Zod(memberParamsSchema)) p: MemberParams, @Body(new Zod(recordTrainingProofBodySchema)) body: RecordTrainingProofBody) {
    return this.memberships.recordProof(access, p.memberId, body);
  }

  @RequireMember()
  @Get(R.list.path)
  @ResponseSchema(memberListResponseSchema)
  list(@CurrentAccess() access: AccessContext, @Query(new Zod(memberListQuerySchema)) query: MemberListQuery) {
    return this.members.list(access, query);
  }

  @RequireMember()
  @Get(R.listIds.path)
  @ResponseSchema(memberListIdsResponseSchema)
  listIds(@CurrentAccess() access: AccessContext, @Query(new Zod(memberListIdsQuerySchema)) query: MemberListIdsQuery) {
    return this.members.listIds(access, query);
  }

  @RequireMember()
  @Get(R.filterOptions.path)
  @ResponseSchema(memberFilterOptionsResponseSchema)
  filterOptions(@CurrentAccess() access: AccessContext) {
    return this.members.filterOptions(access);
  }

  @RequireMember()
  @Get(R.createForm.path)
  @ResponseSchema(memberCreateFormResponseSchema)
  createForm(@CurrentAccess() access: AccessContext) {
    return this.members.createForm(access);
  }

  @RequireMember()
  @Get(R.duplicateCheck.path)
  @ResponseSchema(duplicateCheckResponseSchema)
  duplicateCheck(@CurrentAccess() access: AccessContext, @Query(new Zod(duplicateCheckQuerySchema)) query: DuplicateCheckQuery) {
    return this.members.duplicateCheck(access, query);
  }

  @RequireMember()
  @Post(R.create.path)
  @Audit('change', 'master-data')
  @ResponseSchema(createdResponseSchema)
  create(@CurrentAccess() access: AccessContext, @CurrentUser() user: AccessUser, @Body(new Zod(createMemberBodySchema)) body: CreateMemberBody) {
    return this.members.create(access, user.id, body);
  }

  @Read()
  @Get(R.header.path)
  @AuditMember('read', 'header')
  @ResponseSchema(memberHeaderResponseSchema)
  header(@CurrentAccess() access: AccessContext, @Param(new Zod(memberParamsSchema)) p: MemberParams) {
    return this.members.header(access, p.memberId);
  }

  @Read()
  @Get(R.masterData.path)
  @AuditMember('read', 'master-data')
  @ResponseSchema(memberMasterDataResponseSchema)
  masterData(@CurrentAccess() access: AccessContext, @Param(new Zod(memberParamsSchema)) p: MemberParams) {
    return this.records.masterData(access, p.memberId);
  }

  @Write()
  @Post(R.updateMasterData.path)
  @HttpCode(200)
  @AuditMember('change', 'master-data')
  @ResponseSchema(memberMasterDataResponseSchema)
  updateMasterData(@CurrentAccess() access: AccessContext, @Param(new Zod(memberParamsSchema)) p: MemberParams, @Body(new Zod(updateMasterDataBodySchema)) body: UpdateMasterDataBody) {
    return this.records.updateMasterData(access, p.memberId, body);
  }

  @Write()
  @Post(R.addGuardian.path)
  @HttpCode(200)
  @AuditMember('change', 'relations')
  @ResponseSchema(memberMasterDataResponseSchema)
  addGuardian(@CurrentAccess() access: AccessContext, @Param(new Zod(memberParamsSchema)) p: MemberParams, @Body(new Zod(guardianInputSchema)) body: GuardianInput) {
    return this.records.addGuardian(access, p.memberId, body);
  }

  @Write()
  @Post(R.removeGuardian.path)
  @HttpCode(200)
  @AuditMember('change', 'relations')
  @ResponseSchema(memberMasterDataResponseSchema)
  removeGuardian(@CurrentAccess() access: AccessContext, @Param(new Zod(memberParamsSchema)) p: MemberParams, @Body(new Zod(removeGuardianBodySchema)) body: RemoveGuardianBody) {
    return this.records.removeGuardian(access, p.memberId, body.relationId);
  }

  @Write()
  @Post(R.updateEmergencyContacts.path)
  @HttpCode(200)
  @AuditMember('change', 'emergency-contacts')
  @ResponseSchema(memberMasterDataResponseSchema)
  updateEmergencyContacts(
    @CurrentAccess() access: AccessContext,
    @Param(new Zod(memberParamsSchema)) p: MemberParams,
    @Body(new Zod(updateEmergencyContactsBodySchema))
    body: UpdateEmergencyContactsBody,
  ) {
    return this.records.updateEmergencyContacts(access, p.memberId, body);
  }

  @Read()
  @Get(R.ensembles.path)
  @AuditMember('read', 'ensembles')
  @ResponseSchema(memberEnsemblesResponseSchema)
  ensembles(@CurrentAccess() access: AccessContext, @Param(new Zod(memberParamsSchema)) p: MemberParams) {
    return this.records.ensembles(access, p.memberId);
  }

  @Write()
  @Post(R.changeEnsembles.path)
  @HttpCode(200)
  @AuditMember('change', 'ensembles')
  @ResponseSchema(memberEnsemblesResponseSchema)
  changeEnsembles(@CurrentAccess() access: AccessContext, @Param(new Zod(memberParamsSchema)) p: MemberParams, @Body(new Zod(changeEnsemblesBodySchema)) body: ChangeEnsemblesBody) {
    return this.records.changeEnsembles(access, p.memberId, body);
  }

  @Read()
  @Get(R.statusHistory.path)
  @AuditMember('read', 'status')
  @ResponseSchema(statusHistoryResponseSchema)
  statusHistory(@Param(new Zod(memberParamsSchema)) p: MemberParams) {
    return this.status.history(p.memberId);
  }

  @Write()
  @Post(R.changeStatus.path)
  @HttpCode(200)
  @AuditMember('change', 'status')
  @ResponseSchema(statusHistoryResponseSchema)
  changeStatus(@CurrentUser() user: AccessUser, @Param(new Zod(memberParamsSchema)) p: MemberParams, @Body(new Zod(changeStatusBodySchema)) body: ChangeStatusBody) {
    return this.status.change(p.memberId, user.id, body);
  }

  @Write()
  @Get(R.exitPreview.path)
  @AuditMember('read', 'exit')
  @ResponseSchema(exitPreviewResponseSchema)
  exitPreview(@Param(new Zod(memberParamsSchema)) p: MemberParams, @Query(new Zod(exitPreviewQuerySchema)) query: ExitPreviewQuery) {
    return this.status.exitPreview(p.memberId, query.noticeDate);
  }

  @Write()
  @Post(R.exit.path)
  @HttpCode(200)
  @AuditMember('change', 'exit')
  @ResponseSchema(statusHistoryResponseSchema)
  exit(@CurrentUser() user: AccessUser, @Param(new Zod(memberParamsSchema)) p: MemberParams, @Body(new Zod(exitMemberBodySchema)) body: ExitMemberBody) {
    return this.status.exit(p.memberId, user.id, body);
  }

  @RequirePermission('member.delete', { memberFrom: MEMBER })
  @Post(R.delete.path)
  @HttpCode(204)
  @AuditMember('change', 'member')
  async delete(@Param(new Zod(memberParamsSchema)) p: MemberParams, @Body(new Zod(deleteMemberBodySchema)) body: DeleteMemberBody) {
    await this.members.delete(p.memberId, body.confirmName);
  }
}
