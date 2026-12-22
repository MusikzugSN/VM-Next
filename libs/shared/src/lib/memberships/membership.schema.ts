import * as z from 'zod';
import { idParam, idSchema, isoDateSchema, isoDateTimeSchema } from '../common/ids.schema';
import { statuteKeySchema } from '../member-settings/statute.schema';
import { statusRefSchema } from '../members/member-data.schema';
import { MEMBERSHIP_ROLES } from './membership-rules';

export const MEMBERSHIP_LIMITS = {
  overrideReason: 500,
  search: 100,
  groupSearchResults: 20,
} as const;

export const membershipRoleSchema = z.enum(MEMBERSHIP_ROLES);

export const membershipModelRefSchema = z.object({
  key: z.string(),
  name: z.string(),
  annualFeeCents: z.number().int().nullable(),
  feeIsMinimum: z.boolean(),
  isGroup: z.boolean(),
  maxAdults: z.number().int().nullable(),
  maxChildren: z.number().int().nullable(),
});
export type MembershipModelRef = z.infer<typeof membershipModelRefSchema>;

export const LIMIT_BREACHES = ['adults', 'children', 'persons'] as const;

export const occupancySchema = z.object({
  referenceDay: isoDateSchema,
  adults: z.number().int(),
  children: z.number().int(),
  maxAdults: z.number().int().nullable(),
  maxChildren: z.number().int().nullable(),
  breaches: z.array(z.enum(LIMIT_BREACHES)),
});
export type OccupancyInfo = z.infer<typeof occupancySchema>;

export const visibleMembershipPersonSchema = z.object({
  visible: z.literal(true),
  entryId: idSchema,
  memberId: idSchema,
  name: z.string(),
  age: z.number().int().nullable(),
  role: membershipRoleSchema,
  nextRole: membershipRoleSchema,
  nextAge: z.number().int().nullable(),
  status: statusRefSchema.nullable(),
  validFrom: isoDateSchema,
  validTo: isoDateSchema.nullable(),
  isPayer: z.boolean(),
  canWrite: z.boolean(),
  trainingProofUntil: isoDateSchema.nullable(),
});

export const hiddenMembershipPersonSchema = z.object({
  visible: z.literal(false),
  entryId: idSchema,
  validFrom: isoDateSchema,
  validTo: isoDateSchema.nullable(),
});

export const membershipPersonSchema = z.discriminatedUnion('visible', [visibleMembershipPersonSchema, hiddenMembershipPersonSchema]);
export type MembershipPerson = z.infer<typeof membershipPersonSchema>;
export type VisibleMembershipPerson = z.infer<typeof visibleMembershipPersonSchema>;

export const PAYER_KINDS = ['member', 'guardian'] as const;

export const payerSchema = z.object({
  kind: z.enum(PAYER_KINDS),
  id: idSchema.nullable(),
  name: z.string().nullable(),
});
export type Payer = z.infer<typeof payerSchema>;

export const MEMBERSHIP_HISTORY_KINDS = ['person-added', 'person-removed', 'model-changed'] as const;

export const membershipHistoryItemSchema = z.object({
  date: isoDateSchema,
  kind: z.enum(MEMBERSHIP_HISTORY_KINDS),
  name: z.string().nullable(),
  model: z.string().nullable(),
});

export const YEAR_END_KINDS = ['limit-exceeded', 'proof-expiring', 'model-outgrown', 'single-remaining', 'model-removed'] as const;
export type YearEndKind = (typeof YEAR_END_KINDS)[number];
export const YEAR_END_ACTIONS = ['switch-model', 'own-membership', 'training-exception', 'proof-recorded'] as const;
export type YearEndAction = (typeof YEAR_END_ACTIONS)[number];

export const yearEndCaseIdSchema = z.string().regex(/^[a-z-]{1,32}\.[0-9a-f-]{36}\.([0-9a-f-]{36}|-)\.\d{4}-\d{2}-\d{2}$/);

export const yearEndCaseSchema = z.object({
  id: yearEndCaseIdSchema,
  kind: z.enum(YEAR_END_KINDS),
  referenceDay: isoDateSchema,
  current: z.boolean(),
  membership: z.object({ id: idSchema, isGroup: z.boolean(), names: z.array(z.string()), hiddenCount: z.number().int() }),
  person: z.object({ id: idSchema, name: z.string() }).nullable(),
  values: z.record(z.string(), z.union([z.string(), z.number(), z.null()])),
  feeBeforeCents: z.number().int().nullable(),
  feeAfterCents: z.number().int().nullable(),
  actions: z.array(
    z.object({
      action: z.enum(YEAR_END_ACTIONS),
      modelKey: z.string().nullable(),
      modelName: z.string().nullable(),
      feeCents: z.number().int().nullable(),
    }),
  ),
});
export type YearEndCase = z.infer<typeof yearEndCaseSchema>;

export const membershipDetailSchema = z.object({
  id: idSchema,
  model: membershipModelRefSchema,
  modelSince: isoDateSchema,
  payer: payerSchema.nullable(),
  persons: z.array(membershipPersonSchema),
  occupancy: occupancySchema,
  nextOccupancy: occupancySchema,
  limitOverride: z.object({ reason: z.string(), at: isoDateTimeSchema, by: z.string().nullable() }).nullable(),
  ageLimits: z.object({ childUntil: z.number().int(), trainingUntil: z.number().int(), referenceDate: z.string() }),
  history: z.array(membershipHistoryItemSchema),
  hints: z.array(yearEndCaseSchema),
  canWrite: z.boolean(),
  today: isoDateSchema,
  models: z.array(membershipModelRefSchema),
  payerOptions: z.array(payerSchema),
});
export type MembershipDetail = z.infer<typeof membershipDetailSchema>;

export const membershipParamsSchema = idParam('membershipId');
export type MembershipParams = z.infer<typeof membershipParamsSchema>;

export const memberMembershipResponseSchema = z.object({
  membership: membershipDetailSchema.nullable(),
  trainingProof: z.object({ provedOn: isoDateSchema, until: isoDateSchema }).nullable(),
  proofMonths: z.number().int(),
  proofApplicable: z.boolean(),
  defaultFrom: isoDateSchema,
  today: isoDateSchema,
  canWrite: z.boolean(),
  models: z.array(membershipModelRefSchema),
});
export type MemberMembershipResponse = z.infer<typeof memberMembershipResponseSchema>;

export const groupSearchQuerySchema = z.object({
  q: z.string().trim().max(MEMBERSHIP_LIMITS.search).optional(),
  memberId: idSchema.optional(),
  birthDate: isoDateSchema.optional(),
  date: isoDateSchema.optional(),
});
export type GroupSearchQuery = z.infer<typeof groupSearchQuerySchema>;

export const groupSearchResponseSchema = z.object({
  role: membershipRoleSchema,
  date: isoDateSchema,
  items: z.array(
    z.object({
      membershipId: idSchema,
      model: z.object({ key: z.string(), name: z.string() }),
      names: z.array(z.string()),
      hiddenCount: z.number().int(),
      adults: z.number().int(),
      children: z.number().int(),
      maxAdults: z.number().int(),
      maxChildren: z.number().int(),
      fits: z.boolean(),
    }),
  ),
});
export type GroupSearchResponse = z.infer<typeof groupSearchResponseSchema>;

export const addPersonBodySchema = z.object({ memberId: idSchema, from: isoDateSchema });
export type AddPersonBody = z.infer<typeof addPersonBodySchema>;

export const removePersonBodySchema = z.object({ memberId: idSchema, to: isoDateSchema, ownModelKey: statuteKeySchema.nullable() });
export type RemovePersonBody = z.infer<typeof removePersonBodySchema>;

export const changeModelBodySchema = z.object({ modelKey: statuteKeySchema, from: isoDateSchema });
export type ChangeModelBody = z.infer<typeof changeModelBodySchema>;

export const setPayerBodySchema = z.object({ kind: z.enum(PAYER_KINDS), id: idSchema });
export type SetPayerBody = z.infer<typeof setPayerBodySchema>;

export const overrideLimitBodySchema = z.object({ reason: z.string().trim().min(1).max(MEMBERSHIP_LIMITS.overrideReason) });
export type OverrideLimitBody = z.infer<typeof overrideLimitBodySchema>;

export const createMembershipBodySchema = z.object({ modelKey: statuteKeySchema, from: isoDateSchema });
export type CreateMembershipBody = z.infer<typeof createMembershipBodySchema>;

export const recordTrainingProofBodySchema = z
  .object({ provedOn: isoDateSchema, until: isoDateSchema })
  .refine((body) => body.until >= body.provedOn, { path: ['until'], message: 'until before provedOn' });
export type RecordTrainingProofBody = z.infer<typeof recordTrainingProofBodySchema>;

export const membershipChoiceSchema = z
  .discriminatedUnion('kind', [z.object({ kind: z.literal('new'), modelKey: statuteKeySchema }), z.object({ kind: z.literal('join'), membershipId: idSchema })])
  .nullable();
export type MembershipChoice = z.infer<typeof membershipChoiceSchema>;
