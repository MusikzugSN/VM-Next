import * as z from 'zod';
import { ensembleOptionSchema } from '../common/ensemble-options.schema';
import { idSchema, isoDateSchema } from '../common/ids.schema';
import { statuteKeySchema } from '../member-settings/statute.schema';
import { membershipChoiceSchema, membershipModelRefSchema } from '../memberships/membership.schema';
import { memberFieldSchema } from '../member-settings/member-fields.schema';
import { customFieldValuesSchema } from '../scores/score-fields.schema';
import { guardianInputSchema, MEMBER_LIMITS, memberMasterFieldsSchema, statusRefSchema } from './member-data.schema';

export const memberCreateFormResponseSchema = z.object({
  ensembles: z.array(ensembleOptionSchema),
  statuses: z.array(statusRefSchema),
  defaultStatusKey: z.string(),
  nextMemberNumber: z.string(),
  today: isoDateSchema,
  models: z.array(membershipModelRefSchema),
  defaultModelKey: z.string().nullable(),
  customFields: z.array(memberFieldSchema),
});
export type MemberCreateFormResponse = z.infer<typeof memberCreateFormResponseSchema>;

export const duplicateCheckQuerySchema = z.object({
  firstName: z.string().trim().min(1).max(MEMBER_LIMITS.name),
  lastName: z.string().trim().min(1).max(MEMBER_LIMITS.name),
  birthDate: isoDateSchema.optional(),
});
export type DuplicateCheckQuery = z.infer<typeof duplicateCheckQuerySchema>;

export const duplicateCheckResponseSchema = z.object({
  items: z.array(
    z.object({
      id: idSchema,
      name: z.string(),
      memberNumber: z.string(),
      birthDate: isoDateSchema.nullable(),
    }),
  ),
});
export type DuplicateCheckResponse = z.infer<typeof duplicateCheckResponseSchema>;

export const createMemberBodySchema = memberMasterFieldsSchema.extend({
  ensembleIds: z.array(idSchema).max(MEMBER_LIMITS.ensembles),
  statusKey: statuteKeySchema,
  guardians: z.array(guardianInputSchema).max(MEMBER_LIMITS.guardians),
  membership: membershipChoiceSchema.default(null),
  customFields: customFieldValuesSchema.default({}),
});
export type CreateMemberBody = z.infer<typeof createMemberBodySchema>;
