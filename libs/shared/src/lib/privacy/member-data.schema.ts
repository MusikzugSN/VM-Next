import * as z from 'zod';
import { ibanSchema } from '../accounting/accounting.schema';
import { idSchema, isoDateSchema } from '../common/ids.schema';
import { memberMasterFieldsSchema } from '../members/member-data.schema';
import { consentDecisionSchema } from '../member-settings/consent-effects.schema';
import { changeRequestSchema } from './change-requests.schema';
import { memberConsentSchema } from './consents.schema';

export const DATA_EXPORT_FORMATS = ['pdf', 'json'] as const;
export const dataExportQuerySchema = z.object({ format: z.enum(DATA_EXPORT_FORMATS).default('pdf') });
export type DataExportQuery = z.infer<typeof dataExportQuerySchema>;

export const myMemberDataResponseSchema = z.object({
  member: memberMasterFieldsSchema.extend({ id: idSchema, memberNumber: z.string() }),
  iban: z.string().nullable(),
  status: z.string().nullable(),
  membership: z.object({ model: z.string(), since: isoDateSchema, group: z.boolean(), annualFeeCents: z.number().int().nullable() }).nullable(),
  activeYears: z.number().int(),
  memberYears: z.number().int(),
  qualifications: z.array(z.object({ name: z.string(), acquiredOn: isoDateSchema, validUntil: isoDateSchema.nullable(), state: z.enum(['valid', 'expiring', 'expired']) })),
  honors: z.array(z.object({ name: z.string(), awardedOn: isoDateSchema })),
  offices: z.array(z.object({ name: z.string(), validFrom: isoDateSchema, validTo: isoDateSchema.nullable() })),
  accountPermission: z.object({ granted: z.boolean(), decidedOn: isoDateSchema.nullable() }),
  openChangeRequests: z.array(changeRequestSchema),
  today: isoDateSchema,
});
export type MyMemberDataResponse = z.infer<typeof myMemberDataResponseSchema>;

export const setMyIbanBodySchema = z.object({ iban: ibanSchema.nullable() });
export type SetMyIbanBody = z.infer<typeof setMyIbanBodySchema>;

export const myConsentsResponseSchema = z.object({
  items: z.array(memberConsentSchema.extend({ text: z.string().nullable(), selfDecidable: z.boolean() })),
  canDecide: z.boolean(),
  today: isoDateSchema,
});
export type MyConsentsResponse = z.infer<typeof myConsentsResponseSchema>;

export const decideMyConsentBodySchema = z.object({ consentTypeId: idSchema, decision: consentDecisionSchema });
export type DecideMyConsentBody = z.infer<typeof decideMyConsentBodySchema>;
