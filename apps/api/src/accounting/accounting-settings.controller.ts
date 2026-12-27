import { Body, Controller, Get, HttpCode, Inject, Param, Post } from '@nestjs/common';
import {
  accountingSettingsResponseSchema,
  API_ROUTES,
  donationSettingsSchema,
  idSchema,
  saveAreaBodySchema,
  saveCategoryBodySchema,
  saveProjectBodySchema,
  taxSettingsSchema,
  type DonationSettings,
  type SaveAreaBody,
  type SaveCategoryBody,
  type SaveProjectBody,
  type TaxSettings,
} from '@vm-web/shared';
import type { AccessContext } from '../access/access-context';
import { CurrentAccess, RequirePermission } from '../access/decorators';
import { ResponseSchema } from '../common/validation/zod-response.interceptor';
import { ZodValidationPipe as Zod } from '../common/validation/zod-validation.pipe';
import { AccountingSettingsService } from './accounting-settings.service';
import { MasterDataRepository } from './master-data.repository';

const R = API_ROUTES.accounting;

@RequirePermission('accounting.settings')
@Controller(R.base)
export class AccountingSettingsController {
  constructor(
    @Inject(AccountingSettingsService) private readonly settings: AccountingSettingsService,
    @Inject(MasterDataRepository) private readonly master: MasterDataRepository,
  ) {}

  @Get(R.settings.path)
  @ResponseSchema(accountingSettingsResponseSchema)
  get(@CurrentAccess() access: AccessContext) {
    return this.settings.get(access);
  }

  @Post(R.updateTaxSettings.path)
  @HttpCode(204)
  updateTax(@Body(new Zod(taxSettingsSchema)) body: TaxSettings) {
    return this.settings.updateTax(body);
  }

  @Post(R.updateDonationSettings.path)
  @HttpCode(204)
  updateDonations(@Body(new Zod(donationSettingsSchema)) body: DonationSettings) {
    return this.settings.updateDonations(body);
  }

  @Post(R.createCategory.path)
  @HttpCode(204)
  createCategory(@Body(new Zod(saveCategoryBodySchema)) body: SaveCategoryBody) {
    return this.master.createCategory(body);
  }

  @Post(R.updateCategory.path)
  @HttpCode(204)
  updateCategory(@Param('categoryId', new Zod(idSchema)) categoryId: string, @Body(new Zod(saveCategoryBodySchema)) body: SaveCategoryBody) {
    return this.master.updateCategory(categoryId, body);
  }

  @Post(R.createArea.path)
  @HttpCode(204)
  createArea(@Body(new Zod(saveAreaBodySchema)) body: SaveAreaBody) {
    return this.master.createArea(body);
  }

  @Post(R.updateArea.path)
  @HttpCode(204)
  updateArea(@Param('areaId', new Zod(idSchema)) areaId: string, @Body(new Zod(saveAreaBodySchema)) body: SaveAreaBody) {
    return this.master.updateArea(areaId, body);
  }

  @Post(R.createProject.path)
  @HttpCode(204)
  createProject(@Body(new Zod(saveProjectBodySchema)) body: SaveProjectBody) {
    return this.master.createProject(body);
  }

  @Post(R.updateProject.path)
  @HttpCode(204)
  updateProject(@Param('projectId', new Zod(idSchema)) projectId: string, @Body(new Zod(saveProjectBodySchema)) body: SaveProjectBody) {
    return this.master.updateProject(projectId, body);
  }
}
