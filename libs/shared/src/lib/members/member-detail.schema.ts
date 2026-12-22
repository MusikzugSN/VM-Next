import * as z from 'zod';
import { ensembleOptionSchema } from '../common/ensemble-options.schema';
import { idSchema, isoDateSchema, refSchema } from '../common/ids.schema';
import { noticePeriodSchema, statuteKeySchema } from '../member-settings/statute.schema';
import { memberFieldSchema } from '../member-settings/member-fields.schema';
import { customFieldValuesSchema } from '../scores/score-fields.schema';
import { emergencyContactSchema, MEMBER_LIMITS, memberMasterFieldsSchema, statusRefSchema } from './member-data.schema';

export const memberAccountStatusSchema = z.enum(['none', 'active', 'blocked']);
export type MemberAccountStatus = z.infer<typeof memberAccountStatusSchema>;

export const memberHeaderResponseSchema = z.object({
  id: idSchema,
  memberNumber: z.string(),
  name: z.string(),
  age: z.number().int().nullable(),
  entryDate: isoDateSchema.nullable(),
  status: statusRefSchema.nullable(),
  exit: z
    .object({
      date: isoDateSchema,
      reason: statusRefSchema.nullable(),
      planned: z.boolean(),
    })
    .nullable(),
  ensembles: z.array(refSchema),
  account: memberAccountStatusSchema,
  missingRequired: z.boolean(),
  canWrite: z.boolean(),
  canDelete: z.boolean(),
});
export type MemberHeaderResponse = z.infer<typeof memberHeaderResponseSchema>;

export const guardianSchema = z.object({
  id: idSchema,
  memberId: idSchema.nullable(),
  name: z.string(),
  phone: z.string().nullable(),
  email: z.string().nullable(),
  street: z.string().nullable(),
  postalCode: z.string().nullable(),
  city: z.string().nullable(),
  isMember: z.boolean(),
});
export type Guardian = z.infer<typeof guardianSchema>;

export const memberMasterDataResponseSchema = memberMasterFieldsSchema.extend({
  id: idSchema,
  memberNumber: z.string(),
  isMinor: z.boolean(),
  guardians: z.array(guardianSchema),
  wards: z.array(refSchema),
  emergencyContacts: z.array(emergencyContactSchema),
  customFieldDefinitions: z.array(memberFieldSchema),
  customFields: customFieldValuesSchema,
});
export type MemberMasterDataResponse = z.infer<typeof memberMasterDataResponseSchema>;

export const updateMasterDataBodySchema = memberMasterFieldsSchema.extend({ customFields: customFieldValuesSchema.optional() });
export type UpdateMasterDataBody = z.infer<typeof updateMasterDataBodySchema>;

export const removeGuardianBodySchema = z.object({ relationId: idSchema });
export type RemoveGuardianBody = z.infer<typeof removeGuardianBodySchema>;

export const updateEmergencyContactsBodySchema = z.object({
  items: z.array(emergencyContactSchema).max(MEMBER_LIMITS.emergencyContacts),
});
export type UpdateEmergencyContactsBody = z.infer<typeof updateEmergencyContactsBodySchema>;

export const memberEnsemblesResponseSchema = z.object({
  items: z.array(
    z.object({
      id: idSchema,
      ensemble: refSchema,
      validFrom: isoDateSchema,
      validTo: isoDateSchema.nullable(),
      own: z.boolean(),
    }),
  ),
  options: z.array(ensembleOptionSchema),
});
export type MemberEnsemblesResponse = z.infer<typeof memberEnsemblesResponseSchema>;

export const changeEnsemblesBodySchema = z
  .object({
    date: isoDateSchema,
    add: z.array(idSchema).max(MEMBER_LIMITS.ensembles),
    remove: z.array(idSchema).max(MEMBER_LIMITS.ensembles),
  })
  .refine((body) => body.add.length + body.remove.length > 0, {
    path: ['add'],
    message: 'nothing to change',
  });
export type ChangeEnsemblesBody = z.infer<typeof changeEnsemblesBodySchema>;

export const statusHistoryItemSchema = z.object({
  id: idSchema,
  status: statusRefSchema,
  validFrom: isoDateSchema,
  validTo: isoDateSchema.nullable(),
  exitReason: statusRefSchema.nullable(),
  noticeDate: isoDateSchema.nullable(),
  deviationReason: z.string().nullable(),
});
export type StatusHistoryItem = z.infer<typeof statusHistoryItemSchema>;

export const statusHistoryResponseSchema = z.object({
  items: z.array(statusHistoryItemSchema),
  statuses: z.array(statusRefSchema),
  minValidFrom: isoDateSchema,
});
export type StatusHistoryResponse = z.infer<typeof statusHistoryResponseSchema>;

export const changeStatusBodySchema = z.object({
  statusKey: statuteKeySchema,
  validFrom: isoDateSchema,
});
export type ChangeStatusBody = z.infer<typeof changeStatusBodySchema>;

export const exitPreviewQuerySchema = z.object({
  noticeDate: isoDateSchema.optional(),
  exitDate: isoDateSchema.optional(),
});
export type ExitPreviewQuery = z.infer<typeof exitPreviewQuerySchema>;

export const exitPreviewResponseSchema = z.object({
  today: isoDateSchema,
  noticeDate: isoDateSchema,
  earliestExitDate: isoDateSchema,
  minExitDate: isoDateSchema,
  notice: noticePeriodSchema,
  reasons: z.array(statusRefSchema.extend({ requiresNotice: z.boolean() })),
  account: z.object({
    status: memberAccountStatusSchema,
    name: z.string().nullable(),
  }),
  alreadyExited: z.boolean(),
});
export type ExitPreviewResponse = z.infer<typeof exitPreviewResponseSchema>;

export const exitMemberBodySchema = z.object({
  noticeDate: isoDateSchema.nullable(),
  exitDate: isoDateSchema,
  reasonKey: statuteKeySchema,
  deviationReason: z.string().trim().min(1).max(MEMBER_LIMITS.deviationReason).nullable(),
  lockAccount: z.boolean(),
});
export type ExitMemberBody = z.infer<typeof exitMemberBodySchema>;

export const deleteMemberBodySchema = z.object({
  confirmName: z
    .string()
    .trim()
    .min(1)
    .max(MEMBER_LIMITS.name * 2 + 1),
});
export type DeleteMemberBody = z.infer<typeof deleteMemberBodySchema>;
