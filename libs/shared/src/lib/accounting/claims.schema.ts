import * as z from 'zod';
import { idSchema, isoDateSchema, isoDateTimeSchema, refSchema } from '../common/ids.schema';
import { cursorQuerySchema, pageSchema } from '../common/pagination.schema';
import { AMOUNT_MAX_CENTS, ENTRY_TEXT_MAX, ibanSchema } from './accounting.schema';
import { donationCertificateSchema } from './donations.schema';

export const CLAIM_ITEMS_MAX = 20;
export const CLAIM_ITEM_TEXT_MAX = 150;
export const CLAIM_KM_MAX = 9999;
export const CLAIM_FILE_FIELD = 'files';
export const CLAIM_META_FIELD = 'meta';
export const CLAIM_REASON_MAX = 500;

export const CLAIM_STATUSES = ['submitted', 'approved', 'paid', 'donated', 'rejected'] as const;
export const claimStatusSchema = z.enum(CLAIM_STATUSES);
export type ClaimStatus = z.infer<typeof claimStatusSchema>;

export const claimOptionsResponseSchema = z.object({
  today: isoDateSchema,
  mileageRateCents: z.number().int(),
  ensembles: z.array(refSchema),
  projects: z.array(z.object({ id: idSchema, name: z.string(), ensemble: refSchema.nullable() })),
  profileIban: z.string().nullable(),
  lastIban: z.string().nullable(),
});
export type ClaimOptionsResponse = z.infer<typeof claimOptionsResponseSchema>;

const claimReasonSchema = z.string().trim().min(1).max(CLAIM_REASON_MAX);
const claimAmountSchema = z.number().int().min(1).max(AMOUNT_MAX_CENTS);
const claimItemShape = { text: z.string().trim().min(1).max(CLAIM_ITEM_TEXT_MAX), spentOn: isoDateSchema };
export const claimItemBodySchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('receipt'), ...claimItemShape, amountCents: claimAmountSchema }),
  z.object({ kind: z.literal('travel'), ...claimItemShape, km: z.number().int().min(1).max(CLAIM_KM_MAX) }),
  z.object({ kind: z.literal('missing'), ...claimItemShape, amountCents: claimAmountSchema, reason: claimReasonSchema }),
]);
export type ClaimItemBody = z.infer<typeof claimItemBodySchema>;

export const createClaimMetaSchema = z
  .object({
    title: z.string().trim().min(1).max(ENTRY_TEXT_MAX),
    ensembleId: idSchema,
    projectId: idSchema.nullable(),
    iban: ibanSchema.nullable(),
    waived: z.boolean(),
    items: z.array(claimItemBodySchema).min(1).max(CLAIM_ITEMS_MAX),
  })
  .refine((claim) => claim.waived || !!claim.iban, { path: ['iban'], error: 'required' });
export type CreateClaimMeta = z.infer<typeof createClaimMetaSchema>;

export const claimAmountCents = (item: ClaimItemBody, mileageRateCents: number): number => (item.kind === 'travel' ? item.km * mileageRateCents : item.amountCents);

export const claimRowSchema = z.object({
  id: idSchema,
  title: z.string(),
  status: claimStatusSchema,
  amountCents: z.number().int(),
  waived: z.boolean(),
  submittedBy: z.string(),
  submittedAt: isoDateTimeSchema,
  ensemble: refSchema,
  project: z.string().nullable(),
});
export type ClaimRow = z.infer<typeof claimRowSchema>;

export const myClaimsQuerySchema = cursorQuerySchema;
export type MyClaimsQuery = z.infer<typeof myClaimsQuerySchema>;
export const myClaimsResponseSchema = pageSchema(claimRowSchema);
export type MyClaimsResponse = z.infer<typeof myClaimsResponseSchema>;

export const CLAIM_VIEWS = ['open', 'approved', 'all'] as const;
export const claimViewSchema = z.enum(CLAIM_VIEWS);
export type ClaimView = z.infer<typeof claimViewSchema>;
export const claimsQuerySchema = cursorQuerySchema.extend({ view: claimViewSchema.default('open') });
export type ClaimsQuery = z.infer<typeof claimsQuerySchema>;
export const claimsResponseSchema = pageSchema(claimRowSchema).extend({ counts: z.object({ open: z.number().int(), approved: z.number().int() }) });
export type ClaimsResponse = z.infer<typeof claimsResponseSchema>;

export const claimDetailsResponseSchema = claimRowSchema.extend({
  items: z.array(
    z.object({
      id: idSchema,
      text: z.string(),
      spentOn: isoDateSchema,
      amountCents: z.number().int(),
      travel: z.object({ km: z.number().int(), rateCents: z.number().int() }).nullable(),
      receipt: z.object({ id: idSchema, fileName: z.string(), mime: z.string() }).nullable(),
      missingReason: z.string().nullable(),
    }),
  ),
  iban: z.string().nullable(),
  ibanMissing: z.boolean(),
  rejectReason: z.string().nullable(),
  decidedBy: z.string().nullable(),
  decidedAt: isoDateTimeSchema.nullable(),
  entryId: idSchema.nullable(),
  isOwn: z.boolean(),
  canDecide: z.boolean(),
  canWithdrawDecision: z.boolean(),
  canDelete: z.boolean(),
  canCertify: z.boolean(),
  certificates: z.array(donationCertificateSchema),
});
export type ClaimDetailsResponse = z.infer<typeof claimDetailsResponseSchema>;

export const approveClaimBodySchema = z.object({
  accountId: idSchema,
  bookedOn: isoDateSchema,
  categories: z.array(z.object({ itemId: idSchema, categoryId: idSchema })).min(1).max(CLAIM_ITEMS_MAX),
  donationCategoryId: idSchema.nullable(),
});
export type ApproveClaimBody = z.infer<typeof approveClaimBodySchema>;
export const rejectClaimBodySchema = z.object({ reason: claimReasonSchema });
export type RejectClaimBody = z.infer<typeof rejectClaimBodySchema>;
