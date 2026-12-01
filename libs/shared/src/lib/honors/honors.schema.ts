import * as z from 'zod';
import { idSchema, isoDateSchema } from '../common/ids.schema';
import { statuteKeySchema } from '../member-settings/statute.schema';
import { HONOR_KINDS, HONOR_LIMITS, HONOR_REASON_MODES, honorAwarderSchema, honorConditionSchema } from './honor-rules.schema';

export const HONOR_CONSENT_STATES = ['granted', 'missing', 'not-needed'] as const;
export const HONOR_DECISIONS = ['approve', 'later', 'agm'] as const;
export const PROPOSAL_STATES = ['open', 'agm', 'approved'] as const;
export const HONOR_EXPORT_FORMATS = ['pdf', 'xlsx'] as const;
export const HONOR_EXPORT_TARGETS = ['all', 'association'] as const;

const memberRefSchema = z.object({ id: idSchema, name: z.string() });
const ruleRefSchema = z.object({ key: z.string(), name: z.string(), awardedBy: honorAwarderSchema });

export const conditionResultSchema = z.object({ condition: honorConditionSchema, reachedOn: isoDateSchema.nullable() });
export type ConditionResultView = z.infer<typeof conditionResultSchema>;

export const honorYearQuerySchema = z.object({ year: z.coerce.number().int().min(1900).max(2200) });
export type HonorYearQuery = z.infer<typeof honorYearQuerySchema>;

export const honorDueItemSchema = z.object({
  id: z.string(),
  member: memberRefSchema,
  rule: ruleRefSchema,
  basis: z.array(conditionResultSchema),
  reachedOn: isoDateSchema,
  consent: z.enum(HONOR_CONSENT_STATES),
  fromProposal: z.boolean(),
  canWrite: z.boolean(),
});
export type HonorDueItem = z.infer<typeof honorDueItemSchema>;

export const honorNamesSchema = z.object({ rules: z.record(z.string(), z.string()), types: z.record(z.string(), z.string()) });
export type HonorNames = z.infer<typeof honorNamesSchema>;

export const honorsDueResponseSchema = z.object({ year: z.number().int(), items: z.array(honorDueItemSchema), names: honorNamesSchema });
export type HonorsDueResponse = z.infer<typeof honorsDueResponseSchema>;

export const proposalIdSchema = z.string().regex(/^[a-z0-9][a-z0-9-]{0,39}\.[0-9a-f-]{36}\.\d{4}$/);

export const honorProposalItemSchema = z.object({
  id: proposalIdSchema,
  member: memberRefSchema,
  rule: ruleRefSchema.extend({ reason: z.enum(HONOR_REASON_MODES) }),
  basis: z.array(conditionResultSchema),
  reachedOn: isoDateSchema,
  state: z.enum(PROPOSAL_STATES),
  reason: z.string().nullable(),
  canWrite: z.boolean(),
});
export type HonorProposalItem = z.infer<typeof honorProposalItemSchema>;

export const honorsProposalsResponseSchema = z.object({ year: z.number().int(), items: z.array(honorProposalItemSchema), names: honorNamesSchema });
export type HonorsProposalsResponse = z.infer<typeof honorsProposalsResponseSchema>;

export const proposalParamsSchema = z.object({ proposalId: proposalIdSchema });
export type ProposalParams = z.infer<typeof proposalParamsSchema>;

export const decideProposalBodySchema = z.object({
  decision: z.enum(HONOR_DECISIONS),
  reason: z.string().trim().min(1).max(HONOR_LIMITS.reason).nullable(),
});
export type DecideProposalBody = z.infer<typeof decideProposalBodySchema>;

export const awardHonorsBodySchema = z.object({
  items: z.array(z.object({ memberId: idSchema, ruleKey: statuteKeySchema })).min(1).max(HONOR_LIMITS.award),
  awardedOn: isoDateSchema,
  occasion: z.string().trim().min(1).max(HONOR_LIMITS.occasion).nullable(),
});
export type AwardHonorsBody = z.infer<typeof awardHonorsBodySchema>;

export const awardedHonorSchema = z.object({
  id: idSchema,
  member: memberRefSchema,
  name: z.string(),
  ruleKey: z.string().nullable(),
  awardedBy: honorAwarderSchema,
  awardedOn: isoDateSchema,
  occasion: z.string().nullable(),
  consent: z.enum(HONOR_CONSENT_STATES),
});
export type AwardedHonor = z.infer<typeof awardedHonorSchema>;

export const honorsAwardedResponseSchema = z.object({ year: z.number().int(), items: z.array(awardedHonorSchema) });
export type HonorsAwardedResponse = z.infer<typeof honorsAwardedResponseSchema>;

export const honorsExportQuerySchema = honorYearQuerySchema.extend({
  format: z.enum(HONOR_EXPORT_FORMATS),
  target: z.enum(HONOR_EXPORT_TARGETS).default('all'),
});
export type HonorsExportQuery = z.infer<typeof honorsExportQuerySchema>;

export const memberHonorsResponseSchema = z.object({
  received: z.array(z.object({ id: idSchema, name: z.string(), ruleKey: z.string().nullable(), awardedBy: honorAwarderSchema, awardedOn: isoDateSchema, occasion: z.string().nullable() })),
  upcoming: z.array(z.object({ ruleKey: z.string(), name: z.string(), kind: z.enum(HONOR_KINDS), awardedBy: honorAwarderSchema, reachedOn: isoDateSchema, due: z.boolean() })),
  proposals: z.array(z.object({ ruleKey: z.string(), name: z.string(), year: z.number().int(), state: z.enum(PROPOSAL_STATES) })),
  rules: z.array(z.object({ key: z.string(), name: z.string(), awardedBy: honorAwarderSchema })),
  today: isoDateSchema,
});
export type MemberHonorsResponse = z.infer<typeof memberHonorsResponseSchema>;

export const addMemberHonorBodySchema = z
  .object({
    ruleKey: statuteKeySchema.nullable(),
    name: z.string().trim().min(1).max(HONOR_LIMITS.occasion).nullable(),
    awardedBy: honorAwarderSchema,
    awardedOn: isoDateSchema,
    occasion: z.string().trim().min(1).max(HONOR_LIMITS.occasion).nullable(),
  })
  .refine((body) => body.ruleKey !== null || body.name !== null, { path: ['name'], message: 'rule or name required' });
export type AddMemberHonorBody = z.infer<typeof addMemberHonorBodySchema>;

export const memberHonorParamsSchema = z.object({ memberId: idSchema, honorId: idSchema });
export type MemberHonorParams = z.infer<typeof memberHonorParamsSchema>;
