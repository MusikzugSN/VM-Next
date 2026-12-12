import { Body, Controller, Get, HttpCode, Inject, Ip, Post } from '@nestjs/common';
import { API_ROUTES, joinConfirmBodySchema, joinConfirmResponseSchema, joinFormResponseSchema, joinSubmitBodySchema, type JoinConfirmBody, type JoinSubmitBody } from '@vm-web/shared';
import { Public } from '../access/decorators';
import { ResponseSchema } from '../common/validation/zod-response.interceptor';
import { ZodValidationPipe as Zod } from '../common/validation/zod-validation.pipe';
import { JoinService } from './join.service';

const R = API_ROUTES.join;

@Public()
@Controller(R.base)
export class JoinController {
  constructor(@Inject(JoinService) private readonly join: JoinService) {}

  @Get(R.form.path)
  @ResponseSchema(joinFormResponseSchema)
  form() {
    return this.join.form();
  }

  @Post(R.submit.path)
  @HttpCode(204)
  async submit(@Ip() ip: string, @Body(new Zod(joinSubmitBodySchema)) body: JoinSubmitBody): Promise<void> {
    await this.join.submit(body, ip);
  }

  @Post(R.confirm.path)
  @HttpCode(200)
  @ResponseSchema(joinConfirmResponseSchema)
  confirm(@Body(new Zod(joinConfirmBodySchema)) body: JoinConfirmBody) {
    return this.join.confirm(body.token);
  }
}
