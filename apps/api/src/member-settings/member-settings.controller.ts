import { Body, Controller, Get, HttpCode, Inject, Param, Post } from '@nestjs/common';
import {
  API_ROUTES,
  checkSettingsSchema,
  type CheckSettings,
  createdResponseSchema,
  createStatuteVersionBodySchema,
  memberNumberSettingsResponseSchema,
  memberNumberSettingsSchema,
  saveStatuteVersionBodySchema,
  statuteVersionDetailsResponseSchema,
  statuteVersionParamsSchema,
  statuteVersionsResponseSchema,
  type CreateStatuteVersionBody,
  type MemberNumberSettings,
  type SaveStatuteVersionBody,
  type StatuteVersionParams,
} from '@vm-web/shared';
import type { AccessUser } from '../access/access.repository';
import { CurrentUser, RequirePermission } from '../access/decorators';
import { ResponseSchema } from '../common/validation/zod-response.interceptor';
import { ZodValidationPipe as Zod } from '../common/validation/zod-validation.pipe';
import { Audit } from '../members-core/audit/audit.decorator';
import { CHECK_SETTINGS_AUDIT_BLOCK, CheckSettingsService } from './check-settings.service';
import { MEMBER_NUMBER_AUDIT_BLOCK, MemberNumberService } from './member-number.service';
import { STATUTE_AUDIT_BLOCK, StatuteService } from './statute.service';

const R = API_ROUTES.memberSettings;

@RequirePermission('member.settings')
@Controller(R.base)
export class MemberSettingsController {
  constructor(
    @Inject(StatuteService) private readonly statute: StatuteService,
    @Inject(MemberNumberService) private readonly memberNumber: MemberNumberService,
    @Inject(CheckSettingsService) private readonly checks: CheckSettingsService,
  ) {}

  @Get(R.statuteVersions.path)
  @ResponseSchema(statuteVersionsResponseSchema)
  versions() {
    return this.statute.versions();
  }

  @Get(R.statuteVersion.path)
  @ResponseSchema(statuteVersionDetailsResponseSchema)
  version(@Param(new Zod(statuteVersionParamsSchema)) p: StatuteVersionParams) {
    return this.statute.details(p.versionId);
  }

  @Post(R.createStatuteVersion.path)
  @Audit('change', STATUTE_AUDIT_BLOCK)
  @ResponseSchema(createdResponseSchema)
  create(@Body(new Zod(createStatuteVersionBodySchema)) body: CreateStatuteVersionBody, @CurrentUser() user: AccessUser) {
    return this.statute.create(body, user.id);
  }

  @Post(R.saveStatuteVersion.path)
  @HttpCode(200)
  @Audit('change', STATUTE_AUDIT_BLOCK)
  @ResponseSchema(statuteVersionDetailsResponseSchema)
  save(@Param(new Zod(statuteVersionParamsSchema)) p: StatuteVersionParams, @Body(new Zod(saveStatuteVersionBodySchema)) body: SaveStatuteVersionBody) {
    return this.statute.save(p.versionId, body);
  }

  @Post(R.discardStatuteVersion.path)
  @Audit('change', STATUTE_AUDIT_BLOCK)
  @HttpCode(204)
  async discard(@Param(new Zod(statuteVersionParamsSchema)) p: StatuteVersionParams) {
    await this.statute.discard(p.versionId);
  }

  @Get(R.memberNumber.path)
  @ResponseSchema(memberNumberSettingsResponseSchema)
  memberNumberSettings() {
    return this.memberNumber.get();
  }

  @Post(R.saveMemberNumber.path)
  @HttpCode(200)
  @Audit('change', MEMBER_NUMBER_AUDIT_BLOCK)
  @ResponseSchema(memberNumberSettingsResponseSchema)
  saveMemberNumberSettings(@Body(new Zod(memberNumberSettingsSchema)) body: MemberNumberSettings) {
    return this.memberNumber.save(body);
  }

  @Get(R.checkSettings.path)
  @ResponseSchema(checkSettingsSchema)
  checkSettings() {
    return this.checks.get();
  }

  @Post(R.saveCheckSettings.path)
  @HttpCode(200)
  @Audit('change', CHECK_SETTINGS_AUDIT_BLOCK)
  @ResponseSchema(checkSettingsSchema)
  saveCheckSettings(@Body(new Zod(checkSettingsSchema)) body: CheckSettings) {
    return this.checks.save(body);
  }
}
