import * as z from 'zod';
import { idSchema, isoDateSchema, shortNameSchema } from '../common/ids.schema';
import { consentDecisionSchema, consentEffectSchema, consentFormSchema, CONSENT_EFFECTS } from '../member-settings/consent-effects.schema';

export const CONSENT_LIMITS = { text: 10000, grantedBy: 200, types: 50 } as const;
export const CONSENT_SELF_AGE = 16;
export const CONSENT_STATES = ['granted', 'revoked', 'open'] as const;
export type ConsentState = (typeof CONSENT_STATES)[number];

export const consentTypeItemSchema = z.object({
  id: idSchema,
  name: z.string(),
  effects: z.array(consentEffectSchema),
  archived: z.boolean(),
  current: z.object({ id: idSchema, validFrom: isoDateSchema, text: z.string() }).nullable(),
  planned: z.object({ id: idSchema, validFrom: isoDateSchema, text: z.string() }).nullable(),
  counts: z.object({ granted: z.number().int(), revoked: z.number().int(), open: z.number().int(), olderText: z.number().int() }),
});
export type ConsentTypeItem = z.infer<typeof consentTypeItemSchema>;

export const consentTypesResponseSchema = z.object({ items: z.array(consentTypeItemSchema), today: isoDateSchema });
export type ConsentTypesResponse = z.infer<typeof consentTypesResponseSchema>;

export const saveConsentTypeBodySchema = z.object({
  id: idSchema.nullable(),
  name: shortNameSchema,
  effects: z.array(consentEffectSchema).max(CONSENT_EFFECTS.length),
  archived: z.boolean().default(false),
  text: z.string().trim().min(1).max(CONSENT_LIMITS.text).nullable(),
});
export type SaveConsentTypeBody = z.infer<typeof saveConsentTypeBodySchema>;

export const consentTypeParamsSchema = z.object({ typeId: idSchema });
export type ConsentTypeParams = z.infer<typeof consentTypeParamsSchema>;

export const newConsentTextBodySchema = z.object({ validFrom: isoDateSchema, text: z.string().trim().min(1).max(CONSENT_LIMITS.text) });
export type NewConsentTextBody = z.infer<typeof newConsentTextBodySchema>;

export const memberConsentSchema = z.object({
  type: z.object({ id: idSchema, name: z.string(), effects: z.array(consentEffectSchema) }),
  state: z.enum(CONSENT_STATES),
  decidedOn: isoDateSchema.nullable(),
  form: consentFormSchema.nullable(),
  grantedBy: z.string().nullable(),
  recordedBy: z.string().nullable(),
  textValidFrom: isoDateSchema.nullable(),
  newerText: z.boolean(),
  history: z.array(z.object({ decision: consentDecisionSchema, decidedOn: isoDateSchema, form: consentFormSchema, grantedBy: z.string().nullable(), recordedBy: z.string().nullable() })),
});
export type MemberConsent = z.infer<typeof memberConsentSchema>;

export const memberConsentsResponseSchema = z.object({ items: z.array(memberConsentSchema), needsGuardian: z.boolean(), guardians: z.array(z.string()), today: isoDateSchema });
export type MemberConsentsResponse = z.infer<typeof memberConsentsResponseSchema>;

export const recordConsentBodySchema = z.object({
  consentTypeId: idSchema,
  decision: consentDecisionSchema,
  form: consentFormSchema.exclude(['form-code', 'import']),
  decidedOn: isoDateSchema,
  grantedBy: z.string().trim().min(1).max(CONSENT_LIMITS.grantedBy).nullable(),
});
export type RecordConsentBody = z.infer<typeof recordConsentBodySchema>;
