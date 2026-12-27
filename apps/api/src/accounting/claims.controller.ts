import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query, UploadedFiles, UseInterceptors } from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import {
  API_ROUTES,
  approveClaimBodySchema,
  CLAIM_FILE_FIELD,
  CLAIM_ITEMS_MAX,
  CLAIM_META_FIELD,
  claimDetailsResponseSchema,
  claimOptionsResponseSchema,
  claimsQuerySchema,
  claimsResponseSchema,
  createdResponseSchema,
  createDonationCertificateBodySchema,
  donationCertificateDraftResponseSchema,
  idSchema,
  myClaimsQuerySchema,
  myClaimsResponseSchema,
  rejectClaimBodySchema,
  type ApproveClaimBody,
  type ClaimsQuery,
  type CreateDonationCertificateBody,
  type MyClaimsQuery,
  type RejectClaimBody,
} from '@vm-web/shared';
import type { AccessContext } from '../access/access-context';
import type { AccessUser } from '../access/access.repository';
import { CurrentAccess, CurrentUser, RequireMember, RequirePermission } from '../access/decorators';
import { ResponseSchema } from '../common/validation/zod-response.interceptor';
import { ZodValidationPipe as Zod } from '../common/validation/zod-validation.pipe';
import type { UploadedFileInfo } from '../uploads/uploads.service';
import { ClaimsService } from './claims.service';
import { DonationCertificatesService } from './donation-certificates.service';

const R = API_ROUTES.accounting;
const OF_CLAIM = { ensembleFrom: { resolver: 'accounting-claim', from: 'param:claimId' } } as const;

@Controller(R.base)
export class ClaimsController {
  constructor(
    @Inject(ClaimsService) private readonly claims: ClaimsService,
    @Inject(DonationCertificatesService) private readonly certificates: DonationCertificatesService,
  ) {}

  @RequireMember()
  @Get(R.claims.path)
  @ResponseSchema(claimsResponseSchema)
  list(@CurrentAccess() access: AccessContext, @Query(new Zod(claimsQuerySchema)) query: ClaimsQuery) {
    return this.claims.list(access, query);
  }

  @RequireMember()
  @Get(R.claimOptions.path)
  @ResponseSchema(claimOptionsResponseSchema)
  options(@CurrentAccess() access: AccessContext) {
    return this.claims.options(access);
  }

  @RequireMember()
  @Get(R.myClaims.path)
  @ResponseSchema(myClaimsResponseSchema)
  mine(@CurrentAccess() access: AccessContext, @Query(new Zod(myClaimsQuerySchema)) query: MyClaimsQuery) {
    return this.claims.mine(access, query);
  }

  @RequireMember()
  @Post(R.createClaim.path)
  @UseInterceptors(FilesInterceptor(CLAIM_FILE_FIELD, CLAIM_ITEMS_MAX))
  @ResponseSchema(createdResponseSchema)
  create(@CurrentAccess() access: AccessContext, @CurrentUser() user: AccessUser, @UploadedFiles() files: UploadedFileInfo[] | undefined, @Body(CLAIM_META_FIELD) meta: unknown) {
    return this.claims.create(access, user, files ?? [], meta);
  }

  @RequireMember()
  @Get(R.claimDetails.path)
  @ResponseSchema(claimDetailsResponseSchema)
  details(@CurrentAccess() access: AccessContext, @Param('claimId', new Zod(idSchema)) claimId: string) {
    return this.claims.details(access, claimId);
  }

  @RequireMember()
  @Post(R.deleteClaim.path)
  @HttpCode(204)
  remove(@CurrentAccess() access: AccessContext, @Param('claimId', new Zod(idSchema)) claimId: string) {
    return this.claims.remove(access, claimId);
  }

  @RequirePermission('accounting.book', OF_CLAIM)
  @Post(R.approveClaim.path)
  @ResponseSchema(createdResponseSchema)
  approve(@CurrentAccess() access: AccessContext, @CurrentUser() user: AccessUser, @Param('claimId', new Zod(idSchema)) claimId: string, @Body(new Zod(approveClaimBodySchema)) body: ApproveClaimBody) {
    return this.claims.approve(access, user, claimId, body);
  }

  @RequirePermission('accounting.book', OF_CLAIM)
  @Post(R.rejectClaim.path)
  @HttpCode(204)
  reject(@CurrentAccess() access: AccessContext, @CurrentUser() user: AccessUser, @Param('claimId', new Zod(idSchema)) claimId: string, @Body(new Zod(rejectClaimBodySchema)) body: RejectClaimBody) {
    return this.claims.reject(access, user, claimId, body.reason);
  }

  @RequirePermission('accounting.book', OF_CLAIM)
  @Post(R.withdrawClaimDecision.path)
  @HttpCode(204)
  withdrawDecision(@CurrentAccess() access: AccessContext, @CurrentUser() user: AccessUser, @Param('claimId', new Zod(idSchema)) claimId: string) {
    return this.claims.withdrawDecision(access, user, claimId);
  }

  @RequirePermission('accounting.book', OF_CLAIM)
  @Get(R.donationCertificateDraft.path)
  @ResponseSchema(donationCertificateDraftResponseSchema)
  certificateDraft(@CurrentAccess() access: AccessContext, @Param('claimId', new Zod(idSchema)) claimId: string) {
    return this.certificates.draft(access, claimId);
  }

  @RequirePermission('accounting.book', OF_CLAIM)
  @Post(R.createDonationCertificate.path)
  @ResponseSchema(createdResponseSchema)
  createCertificate(
    @CurrentAccess() access: AccessContext,
    @CurrentUser() user: AccessUser,
    @Param('claimId', new Zod(idSchema)) claimId: string,
    @Body(new Zod(createDonationCertificateBodySchema)) body: CreateDonationCertificateBody,
  ) {
    return this.certificates.create(access, user, claimId, body);
  }
}
