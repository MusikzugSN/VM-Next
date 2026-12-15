import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query } from '@nestjs/common';
import {
  API_ROUTES,
  printJobBodySchema,
  printJobResponseSchema,
  printJobTokenParamsSchema,
  printPlanResponseSchema,
  printSetupEnsemblesResponseSchema,
  printQuerySchema,
  type PrintJobBody,
  type PrintQuery,
} from '@vm-web/shared';
import type { AccessContext } from '../access/access-context';
import { CurrentAccess, RequireMember } from '../access/decorators';
import { ResponseSchema } from '../common/validation/zod-response.interceptor';
import { ZodValidationPipe as Zod } from '../common/validation/zod-validation.pipe';
import { PrintService } from './print.service';

const PRINT = API_ROUTES.print;

@RequireMember()
@Controller(PRINT.base)
export class PrintController {
  constructor(@Inject(PrintService) private readonly print: PrintService) {}

  @Get(PRINT.printPlan.path)
  @ResponseSchema(printPlanResponseSchema)
  plan(@CurrentAccess() access: AccessContext, @Query(new Zod(printQuerySchema)) q: PrintQuery) {
    return this.print.plan(access, q);
  }

  @Get(PRINT.setupEnsembles.path)
  @ResponseSchema(printSetupEnsemblesResponseSchema)
  setupEnsembles(@CurrentAccess() access: AccessContext) {
    return this.print.setupEnsembles(access);
  }

  @Post(PRINT.printJob.path)
  @HttpCode(200)
  @ResponseSchema(printJobResponseSchema)
  printJob(@CurrentAccess() access: AccessContext, @Body(new Zod(printJobBodySchema)) body: PrintJobBody) {
    return this.print.createJob(access, body);
  }

  @Post(PRINT.closePrintJob.path)
  @HttpCode(204)
  async closePrintJob(@CurrentAccess() access: AccessContext, @Param(new Zod(printJobTokenParamsSchema)) p: { token: string }): Promise<void> {
    await this.print.closeJob(access, p.token);
  }
}
