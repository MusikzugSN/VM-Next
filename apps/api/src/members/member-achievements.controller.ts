import { Body, Controller, Get, HttpCode, Inject, Param, Post } from '@nestjs/common';
import {
  addCriminalRecordNoteBodySchema,
  addMemberHonorBodySchema,
  addOfficeBodySchema,
  addQualificationBodySchema,
  API_ROUTES,
  criminalRecordNotesResponseSchema,
  endOfficeBodySchema,
  memberHonorParamsSchema,
  memberHonorsResponseSchema,
  memberOfficeParamsSchema,
  memberOfficesResponseSchema,
  memberParamsSchema,
  memberQualificationParamsSchema,
  memberQualificationsResponseSchema,
  updateQualificationBodySchema,
  type AddCriminalRecordNoteBody,
  type AddMemberHonorBody,
  type AddOfficeBody,
  type AddQualificationBody,
  type EndOfficeBody,
  type MemberHonorParams,
  type MemberOfficeParams,
  type MemberParams,
  type MemberQualificationParams,
  type UpdateQualificationBody,
} from '@vm-web/shared';
import type { AccessContext } from '../access/access-context';
import type { AccessUser } from '../access/access.repository';
import { CurrentAccess, CurrentUser, RequirePermission } from '../access/decorators';
import { ResponseSchema } from '../common/validation/zod-response.interceptor';
import { ZodValidationPipe as Zod } from '../common/validation/zod-validation.pipe';
import { HonorsService } from '../honors/honors.service';
import { Audit, type AuditKind } from '../members-core/audit/audit.decorator';
import { MemberAchievementsService } from './member-achievements.service';

const R = API_ROUTES.members;
const MEMBER = 'param:memberId' as const;
const AuditMember = (kind: AuditKind, block: string) => Audit(kind, block, { memberParam: 'memberId' });
const Read = () => RequirePermission('member.read', { memberFrom: MEMBER });
const Write = () => RequirePermission('member.write', { memberFrom: MEMBER });

@Controller(R.base)
export class MemberAchievementsController {
  constructor(
    @Inject(MemberAchievementsService) private readonly achievements: MemberAchievementsService,
    @Inject(HonorsService) private readonly honors: HonorsService,
  ) {}

  @Read()
  @Get(R.qualifications.path)
  @AuditMember('read', 'qualifications')
  @ResponseSchema(memberQualificationsResponseSchema)
  qualifications(@Param(new Zod(memberParamsSchema)) p: MemberParams) {
    return this.achievements.qualifications(p.memberId);
  }

  @Write()
  @Post(R.addQualification.path)
  @HttpCode(200)
  @AuditMember('change', 'qualifications')
  @ResponseSchema(memberQualificationsResponseSchema)
  addQualification(@Param(new Zod(memberParamsSchema)) p: MemberParams, @Body(new Zod(addQualificationBodySchema)) body: AddQualificationBody) {
    return this.achievements.addQualification(p.memberId, body);
  }

  @Write()
  @Post(R.updateQualification.path)
  @HttpCode(200)
  @AuditMember('change', 'qualifications')
  @ResponseSchema(memberQualificationsResponseSchema)
  updateQualification(@Param(new Zod(memberQualificationParamsSchema)) p: MemberQualificationParams, @Body(new Zod(updateQualificationBodySchema)) body: UpdateQualificationBody) {
    return this.achievements.updateQualification(p.memberId, p.qualificationId, body);
  }

  @Write()
  @Post(R.removeQualification.path)
  @HttpCode(200)
  @AuditMember('change', 'qualifications')
  @ResponseSchema(memberQualificationsResponseSchema)
  removeQualification(@Param(new Zod(memberQualificationParamsSchema)) p: MemberQualificationParams) {
    return this.achievements.removeQualification(p.memberId, p.qualificationId);
  }

  @Read()
  @Get(R.criminalRecordNotes.path)
  @AuditMember('read', 'criminal-record')
  @ResponseSchema(criminalRecordNotesResponseSchema)
  criminalRecordNotes(@CurrentAccess() access: AccessContext, @Param(new Zod(memberParamsSchema)) p: MemberParams) {
    return this.achievements.criminalRecordNotes(access, p.memberId);
  }

  @RequirePermission('member.criminal-record', { memberFrom: MEMBER })
  @Post(R.addCriminalRecordNote.path)
  @HttpCode(200)
  @AuditMember('change', 'criminal-record')
  @ResponseSchema(criminalRecordNotesResponseSchema)
  addCriminalRecordNote(
    @CurrentAccess() access: AccessContext,
    @CurrentUser() user: AccessUser,
    @Param(new Zod(memberParamsSchema)) p: MemberParams,
    @Body(new Zod(addCriminalRecordNoteBodySchema)) body: AddCriminalRecordNoteBody,
  ) {
    return this.achievements.addCriminalRecordNote(access, user, p.memberId, body);
  }

  @Read()
  @Get(R.honors.path)
  @AuditMember('read', 'honors')
  @ResponseSchema(memberHonorsResponseSchema)
  memberHonors(@Param(new Zod(memberParamsSchema)) p: MemberParams) {
    return this.honors.memberHonors(p.memberId);
  }

  @Write()
  @Post(R.addHonor.path)
  @HttpCode(200)
  @AuditMember('change', 'honors')
  @ResponseSchema(memberHonorsResponseSchema)
  addHonor(@CurrentUser() user: AccessUser, @Param(new Zod(memberParamsSchema)) p: MemberParams, @Body(new Zod(addMemberHonorBodySchema)) body: AddMemberHonorBody) {
    return this.honors.addMemberHonor(p.memberId, user.id, body);
  }

  @Write()
  @Post(R.removeHonor.path)
  @HttpCode(200)
  @AuditMember('change', 'honors')
  @ResponseSchema(memberHonorsResponseSchema)
  removeHonor(@Param(new Zod(memberHonorParamsSchema)) p: MemberHonorParams) {
    return this.honors.removeMemberHonor(p.memberId, p.honorId);
  }

  @Read()
  @Get(R.offices.path)
  @AuditMember('read', 'offices')
  @ResponseSchema(memberOfficesResponseSchema)
  offices(@Param(new Zod(memberParamsSchema)) p: MemberParams) {
    return this.achievements.offices(p.memberId);
  }

  @Write()
  @Post(R.addOffice.path)
  @HttpCode(200)
  @AuditMember('change', 'offices')
  @ResponseSchema(memberOfficesResponseSchema)
  addOffice(@Param(new Zod(memberParamsSchema)) p: MemberParams, @Body(new Zod(addOfficeBodySchema)) body: AddOfficeBody) {
    return this.achievements.addOffice(p.memberId, body);
  }

  @Write()
  @Post(R.endOffice.path)
  @HttpCode(200)
  @AuditMember('change', 'offices')
  @ResponseSchema(memberOfficesResponseSchema)
  endOffice(@Param(new Zod(memberOfficeParamsSchema)) p: MemberOfficeParams, @Body(new Zod(endOfficeBodySchema)) body: EndOfficeBody) {
    return this.achievements.endOffice(p.memberId, p.officeId, body.validTo);
  }

  @Write()
  @Post(R.removeOffice.path)
  @HttpCode(200)
  @AuditMember('change', 'offices')
  @ResponseSchema(memberOfficesResponseSchema)
  removeOffice(@Param(new Zod(memberOfficeParamsSchema)) p: MemberOfficeParams) {
    return this.achievements.removeOffice(p.memberId, p.officeId);
  }
}
