import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query } from '@nestjs/common';
import {
  API_ROUTES,
  consentTypeParamsSchema,
  consentTypesResponseSchema,
  newConsentTextBodySchema,
  retentionSchema,
  joinSettingsResponseSchema,
  joinSettingsSchema,
  type JoinSettings,
  saveConsentTypeBodySchema,
  type ConsentTypeParams,
  type NewConsentTextBody,
  type Retention,
  type SaveConsentTypeBody,
  createHonorRuleVersionBodySchema,
  honorRulesQuerySchema,
  honorRulesResponseSchema,
  honorRuleVersionParamsSchema,
  previewHonorRuleBodySchema,
  previewHonorRuleResponseSchema,
  qualificationTypeParamsSchema,
  qualificationTypesResponseSchema,
  removeHonorRuleBodySchema,
  saveHonorRuleBodySchema,
  saveQualificationTypeBodySchema,
  type CreateHonorRuleVersionBody,
  type HonorRulesQuery,
  type HonorRuleVersionParams,
  type PreviewHonorRuleBody,
  type QualificationTypeParams,
  type RemoveHonorRuleBody,
  type SaveHonorRuleBody,
  type SaveQualificationTypeBody,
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
  createMemberFieldBodySchema,
  memberFieldParamsSchema,
  memberFieldsResponseSchema,
  reorderFieldsBodySchema,
  updateMemberFieldBodySchema,
  type CreateMemberFieldBody,
  type MemberFieldParams,
  type ReorderFieldsBody,
  type UpdateMemberFieldBody,
} from '@vm-web/shared';
import type { AccessUser } from '../access/access.repository';
import { CurrentUser, RequirePermission } from '../access/decorators';
import { ResponseSchema } from '../common/validation/zod-response.interceptor';
import { ZodValidationPipe as Zod } from '../common/validation/zod-validation.pipe';
import { Audit } from '../members-core/audit/audit.decorator';
import { CONSENT_TYPES_AUDIT_BLOCK, ConsentTypesService } from './consent-types.service';
import { RETENTION_AUDIT_BLOCK, RetentionService } from './retention.service';
import { JOIN_SETTINGS_AUDIT_BLOCK, JoinSettingsService } from './join-settings.service';
import { HONOR_RULES_AUDIT_BLOCK, HonorRulesService } from './honor-rules.service';
import { QUALIFICATION_TYPES_AUDIT_BLOCK, QualificationTypesService } from './qualification-types.service';
import { CHECK_SETTINGS_AUDIT_BLOCK, CheckSettingsService } from './check-settings.service';
import { MEMBER_NUMBER_AUDIT_BLOCK, MemberNumberService } from './member-number.service';
import { STATUTE_AUDIT_BLOCK, StatuteService } from './statute.service';
import { MEMBER_FIELDS_AUDIT_BLOCK, MemberFieldsService } from './member-fields.service';

const R = API_ROUTES.memberSettings;

@RequirePermission('member.settings')
@Controller(R.base)
export class MemberSettingsController {
  constructor(
    @Inject(StatuteService) private readonly statute: StatuteService,
    @Inject(MemberNumberService) private readonly memberNumber: MemberNumberService,
    @Inject(CheckSettingsService) private readonly checks: CheckSettingsService,
    @Inject(QualificationTypesService) private readonly qualificationTypes: QualificationTypesService,
    @Inject(HonorRulesService) private readonly honorRules: HonorRulesService,
    @Inject(ConsentTypesService) private readonly consentTypes: ConsentTypesService,
    @Inject(RetentionService) private readonly retention: RetentionService,
    @Inject(JoinSettingsService) private readonly join: JoinSettingsService,
    @Inject(MemberFieldsService) private readonly fields: MemberFieldsService,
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

  @Get(R.qualificationTypes.path)
  @ResponseSchema(qualificationTypesResponseSchema)
  qualificationTypeList() {
    return this.qualificationTypes.list();
  }

  @Post(R.saveQualificationType.path)
  @HttpCode(200)
  @Audit('change', QUALIFICATION_TYPES_AUDIT_BLOCK)
  @ResponseSchema(qualificationTypesResponseSchema)
  saveQualificationType(@Body(new Zod(saveQualificationTypeBodySchema)) body: SaveQualificationTypeBody) {
    return this.qualificationTypes.save(body);
  }

  @Post(R.applyQualificationTemplate.path)
  @HttpCode(200)
  @Audit('change', QUALIFICATION_TYPES_AUDIT_BLOCK)
  @ResponseSchema(qualificationTypesResponseSchema)
  applyQualificationTemplate() {
    return this.qualificationTypes.applyTemplate();
  }

  @Post(R.archiveQualificationType.path)
  @HttpCode(200)
  @Audit('change', QUALIFICATION_TYPES_AUDIT_BLOCK)
  @ResponseSchema(qualificationTypesResponseSchema)
  archiveQualificationType(@Param(new Zod(qualificationTypeParamsSchema)) p: QualificationTypeParams) {
    return this.qualificationTypes.archive(p.typeId);
  }

  @Get(R.honorRules.path)
  @ResponseSchema(honorRulesResponseSchema)
  honorRuleDetails(@Query(new Zod(honorRulesQuerySchema)) query: HonorRulesQuery) {
    return this.honorRules.details(query.versionId);
  }

  @Post(R.createHonorRuleVersion.path)
  @Audit('change', HONOR_RULES_AUDIT_BLOCK)
  @ResponseSchema(createdResponseSchema)
  createHonorRuleVersion(@Body(new Zod(createHonorRuleVersionBodySchema)) body: CreateHonorRuleVersionBody, @CurrentUser() user: AccessUser) {
    return this.honorRules.create(body, user.id);
  }

  @Post(R.previewHonorRule.path)
  @HttpCode(200)
  @ResponseSchema(previewHonorRuleResponseSchema)
  previewHonorRule(@Body(new Zod(previewHonorRuleBodySchema)) body: PreviewHonorRuleBody) {
    return this.honorRules.preview(body.rule);
  }

  @Post(R.saveHonorRule.path)
  @HttpCode(200)
  @Audit('change', HONOR_RULES_AUDIT_BLOCK)
  @ResponseSchema(honorRulesResponseSchema)
  saveHonorRule(@Param(new Zod(honorRuleVersionParamsSchema)) p: HonorRuleVersionParams, @Body(new Zod(saveHonorRuleBodySchema)) body: SaveHonorRuleBody) {
    return this.honorRules.saveRule(p.versionId, body);
  }

  @Post(R.removeHonorRule.path)
  @HttpCode(200)
  @Audit('change', HONOR_RULES_AUDIT_BLOCK)
  @ResponseSchema(honorRulesResponseSchema)
  removeHonorRule(@Param(new Zod(honorRuleVersionParamsSchema)) p: HonorRuleVersionParams, @Body(new Zod(removeHonorRuleBodySchema)) body: RemoveHonorRuleBody) {
    return this.honorRules.removeRule(p.versionId, body.key);
  }

  @Post(R.discardHonorRuleVersion.path)
  @HttpCode(204)
  @Audit('change', HONOR_RULES_AUDIT_BLOCK)
  async discardHonorRuleVersion(@Param(new Zod(honorRuleVersionParamsSchema)) p: HonorRuleVersionParams) {
    await this.honorRules.discard(p.versionId);
  }

  @Get(R.consentTypes.path)
  @ResponseSchema(consentTypesResponseSchema)
  consentTypeList() {
    return this.consentTypes.list();
  }

  @Post(R.saveConsentType.path)
  @HttpCode(200)
  @Audit('change', CONSENT_TYPES_AUDIT_BLOCK)
  @ResponseSchema(consentTypesResponseSchema)
  saveConsentType(@Body(new Zod(saveConsentTypeBodySchema)) body: SaveConsentTypeBody) {
    return this.consentTypes.save(body);
  }

  @Post(R.newConsentText.path)
  @HttpCode(200)
  @Audit('change', CONSENT_TYPES_AUDIT_BLOCK)
  @ResponseSchema(consentTypesResponseSchema)
  newConsentText(@Param(new Zod(consentTypeParamsSchema)) p: ConsentTypeParams, @Body(new Zod(newConsentTextBodySchema)) body: NewConsentTextBody) {
    return this.consentTypes.newText(p.typeId, body);
  }

  @Get(R.retention.path)
  @ResponseSchema(retentionSchema)
  retentionSettings() {
    return this.retention.get();
  }

  @Post(R.saveRetention.path)
  @HttpCode(200)
  @Audit('change', RETENTION_AUDIT_BLOCK)
  @ResponseSchema(retentionSchema)
  saveRetention(@Body(new Zod(retentionSchema)) body: Retention) {
    return this.retention.save(body);
  }

  @Get(R.joinSettings.path)
  @ResponseSchema(joinSettingsResponseSchema)
  joinSettings() {
    return this.join.view();
  }

  @Post(R.saveJoinSettings.path)
  @HttpCode(200)
  @Audit('change', JOIN_SETTINGS_AUDIT_BLOCK)
  @ResponseSchema(joinSettingsResponseSchema)
  saveJoinSettings(@Body(new Zod(joinSettingsSchema)) body: JoinSettings) {
    return this.join.save(body);
  }

  @Get(R.memberFields.path)
  @ResponseSchema(memberFieldsResponseSchema)
  memberFields() {
    return this.fields.list();
  }

  @Post(R.createMemberField.path)
  @Audit('change', MEMBER_FIELDS_AUDIT_BLOCK)
  @ResponseSchema(createdResponseSchema)
  createMemberField(@Body(new Zod(createMemberFieldBodySchema)) body: CreateMemberFieldBody) {
    return this.fields.create(body);
  }

  @Post(R.updateMemberField.path)
  @HttpCode(204)
  @Audit('change', MEMBER_FIELDS_AUDIT_BLOCK)
  async updateMemberField(@Param(new Zod(memberFieldParamsSchema)) p: MemberFieldParams, @Body(new Zod(updateMemberFieldBodySchema)) body: UpdateMemberFieldBody) {
    await this.fields.update(p.fieldId, body);
  }

  @Post(R.deleteMemberField.path)
  @HttpCode(204)
  @Audit('change', MEMBER_FIELDS_AUDIT_BLOCK)
  async deleteMemberField(@Param(new Zod(memberFieldParamsSchema)) p: MemberFieldParams) {
    await this.fields.delete(p.fieldId);
  }

  @Post(R.reorderMemberFields.path)
  @HttpCode(204)
  @Audit('change', MEMBER_FIELDS_AUDIT_BLOCK)
  async reorderMemberFields(@Body(new Zod(reorderFieldsBodySchema)) body: ReorderFieldsBody) {
    await this.fields.reorder(body.fieldIds);
  }
}
