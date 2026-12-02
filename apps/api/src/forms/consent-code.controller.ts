import { Body, Controller, Get, HttpCode, Inject, Ip, Param, Post, Req } from '@nestjs/common';
import {
  API_ROUTES,
  consentCodeResponseSchema,
  CSRF_HEADER,
  formCodeParamsSchema,
  submitConsentCodeBodySchema,
  verifyConsentCodeBodySchema,
  verifyConsentCodeResponseSchema,
  type FormCodeParams,
  type SubmitConsentCodeBody,
  type VerifyConsentCodeBody,
} from '@vm-web/shared';
import { Public, type AuthenticatedRequest } from '../access/decorators';
import { tokensMatch } from '../access/session.guard';
import { ResponseSchema } from '../common/validation/zod-response.interceptor';
import { ZodValidationPipe as Zod } from '../common/validation/zod-validation.pipe';
import { ConsentCodeService } from './consent-code.service';

const R = API_ROUTES.consentCode;

function csrfValid(req: AuthenticatedRequest): boolean {
  const header = req.headers[CSRF_HEADER.toLowerCase()];
  return !!req.vmweb && tokensMatch(req.vmweb.session.csrfToken, Array.isArray(header) ? header[0] : header);
}

@Public()
@Controller(R.base)
export class ConsentCodeController {
  constructor(@Inject(ConsentCodeService) private readonly codes: ConsentCodeService) {}

  @Get(R.resolve.path)
  @ResponseSchema(consentCodeResponseSchema)
  resolve(@Req() req: AuthenticatedRequest, @Ip() ip: string, @Param(new Zod(formCodeParamsSchema)) p: FormCodeParams) {
    return this.codes.resolve(p.code, req.vmweb, ip);
  }

  @Post(R.verify.path)
  @HttpCode(200)
  @ResponseSchema(verifyConsentCodeResponseSchema)
  verify(@Ip() ip: string, @Param(new Zod(formCodeParamsSchema)) p: FormCodeParams, @Body(new Zod(verifyConsentCodeBodySchema)) body: VerifyConsentCodeBody) {
    return this.codes.verify(p.code, body.birthDate, ip);
  }

  @Post(R.submit.path)
  @HttpCode(204)
  async submit(
    @Req() req: AuthenticatedRequest,
    @Ip() ip: string,
    @Param(new Zod(formCodeParamsSchema)) p: FormCodeParams,
    @Body(new Zod(submitConsentCodeBodySchema)) body: SubmitConsentCodeBody,
  ): Promise<void> {
    await this.codes.submit(p.code, body, req.vmweb, csrfValid(req), ip);
  }
}
