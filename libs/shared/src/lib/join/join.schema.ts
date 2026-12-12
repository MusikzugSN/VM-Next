import * as z from 'zod';
import { idSchema, isoDateSchema, isoDateTimeSchema } from '../common/ids.schema';
import { statuteKeySchema } from '../member-settings/statute.schema';
import { MEMBER_LIMITS, memberGenderSchema } from '../members/member-data.schema';

export const JOIN_FIELDS = ['address', 'phone', 'gender', 'instrument'] as const;
export type JoinField = (typeof JOIN_FIELDS)[number];
export const JOIN_FIELD_MODES = ['required', 'optional', 'hidden'] as const;
export type JoinFieldMode = (typeof JOIN_FIELD_MODES)[number];
export const JOIN_LIMITS = { instrument: 200, confirmDays: { min: 1, max: 60 }, reason: 500 } as const;
export const JOIN_GUARDIAN_AGE = 18;
export const APPLICATION_STATES = ['unconfirmed', 'confirmed', 'accepted', 'rejected'] as const;
export type ApplicationState = (typeof APPLICATION_STATES)[number];

const fieldModes = z.object({
  address: z.enum(JOIN_FIELD_MODES),
  phone: z.enum(JOIN_FIELD_MODES),
  gender: z.enum(JOIN_FIELD_MODES),
  instrument: z.enum(JOIN_FIELD_MODES),
});

export const joinSettingsSchema = z.object({
  enabled: z.boolean(),
  fields: fieldModes,
  modelKeys: z.array(statuteKeySchema).max(50),
  consentTypeIds: z.array(idSchema).max(50),
  startStatusKey: statuteKeySchema.nullable(),
  confirmDays: z.number().int().min(JOIN_LIMITS.confirmDays.min).max(JOIN_LIMITS.confirmDays.max),
});
export type JoinSettings = z.infer<typeof joinSettingsSchema>;

export const DEFAULT_JOIN_SETTINGS: JoinSettings = {
  enabled: false,
  fields: { address: 'required', phone: 'optional', gender: 'optional', instrument: 'optional' },
  modelKeys: [],
  consentTypeIds: [],
  startStatusKey: null,
  confirmDays: 7,
};

const modelOption = z.object({ key: z.string(), name: z.string(), annualFeeCents: z.number().int().nullable(), feeIsMinimum: z.boolean() });

export const joinSettingsResponseSchema = z.object({
  settings: joinSettingsSchema,
  mailConfigured: z.boolean(),
  publicUrl: z.string(),
  models: z.array(modelOption),
  consentTypes: z.array(z.object({ id: idSchema, name: z.string() })),
  statuses: z.array(z.object({ key: z.string(), name: z.string() })),
});
export type JoinSettingsResponse = z.infer<typeof joinSettingsResponseSchema>;

export const joinFormResponseSchema = z.object({
  clubName: z.string(),
  fields: fieldModes,
  models: z.array(modelOption),
  consents: z.array(z.object({ id: idSchema, name: z.string(), text: z.string() })),
  links: z.object({ statuteUrl: z.string().nullable(), feeRulesUrl: z.string().nullable() }),
  guardianAge: z.number().int(),
  today: isoDateSchema,
});
export type JoinFormResponse = z.infer<typeof joinFormResponseSchema>;

const text = (max: number) => z.string().trim().max(max).transform((v) => v || null).nullable();
const name = z.string().trim().min(1).max(MEMBER_LIMITS.name);

export const joinGuardianSchema = z.object({
  firstName: name,
  lastName: name,
  phone: text(MEMBER_LIMITS.phone),
  email: z.email().max(MEMBER_LIMITS.email).nullable(),
  agrees: z.literal(true),
});
export type JoinGuardian = z.infer<typeof joinGuardianSchema>;

export const joinSubmitBodySchema = z.object({
  firstName: name,
  lastName: name,
  birthDate: isoDateSchema,
  email: z.email().max(MEMBER_LIMITS.email),
  gender: memberGenderSchema.nullable(),
  phone: text(MEMBER_LIMITS.phone),
  street: text(MEMBER_LIMITS.street),
  postalCode: text(MEMBER_LIMITS.postalCode),
  city: text(MEMBER_LIMITS.city),
  instrument: text(JOIN_LIMITS.instrument),
  modelKey: statuteKeySchema.nullable(),
  consents: z
    .array(z.object({ consentTypeId: idSchema, granted: z.boolean() }))
    .max(50)
    .refine((c) => new Set(c.map((x) => x.consentTypeId)).size === c.length, 'duplicate consent type'),
  guardian: joinGuardianSchema.nullable(),
  statuteAccepted: z.literal(true),
  website: z.string().max(200).default(''),
});
export type JoinSubmitBody = z.infer<typeof joinSubmitBodySchema>;

export const joinConfirmBodySchema = z.object({ token: z.string().min(16).max(200) });
export type JoinConfirmBody = z.infer<typeof joinConfirmBodySchema>;

export const joinConfirmResponseSchema = z.object({ state: z.enum(['confirmed', 'already-confirmed']) });
export type JoinConfirmResponse = z.infer<typeof joinConfirmResponseSchema>;

export const applicationParamsSchema = z.object({ applicationId: idSchema });
export type ApplicationParams = z.infer<typeof applicationParamsSchema>;

export const applicationSchema = z.object({
  id: idSchema,
  state: z.enum(APPLICATION_STATES),
  createdAt: isoDateTimeSchema,
  confirmedAt: isoDateTimeSchema.nullable(),
  decidedAt: isoDateTimeSchema.nullable(),
  decidedBy: z.string().nullable(),
  reason: z.string().nullable(),
  memberId: idSchema.nullable(),
  person: z.object({
    firstName: z.string(),
    lastName: z.string(),
    birthDate: isoDateSchema,
    age: z.number().int(),
    email: z.string(),
    gender: memberGenderSchema.nullable(),
    phone: z.string().nullable(),
    street: z.string().nullable(),
    postalCode: z.string().nullable(),
    city: z.string().nullable(),
    instrument: z.string().nullable(),
  }),
  model: z.object({ key: z.string(), name: z.string(), annualFeeCents: z.number().int().nullable() }).nullable(),
  guardian: z.object({ firstName: z.string(), lastName: z.string(), phone: z.string().nullable(), email: z.string().nullable() }).nullable(),
  consents: z.array(z.object({ id: idSchema, name: z.string(), granted: z.boolean() })),
  statuteFrom: isoDateSchema.nullable(),
  startStatus: z.object({ key: z.string(), name: z.string() }).nullable(),
  statuses: z.array(z.object({ key: z.string(), name: z.string() })),
  ensembles: z.array(z.object({ id: idSchema, name: z.string() })),
  accountPermission: z.boolean(),
});
export type Application = z.infer<typeof applicationSchema>;

export const acceptApplicationBodySchema = z.object({ ensembleIds: z.array(idSchema).max(MEMBER_LIMITS.ensembles), statusKey: statuteKeySchema });
export type AcceptApplicationBody = z.infer<typeof acceptApplicationBodySchema>;

export const acceptApplicationResponseSchema = z.object({ memberId: idSchema, canCreateAccount: z.boolean() });
export type AcceptApplicationResponse = z.infer<typeof acceptApplicationResponseSchema>;

export const rejectApplicationBodySchema = z.object({ reason: z.string().trim().min(1).max(JOIN_LIMITS.reason) });
export type RejectApplicationBody = z.infer<typeof rejectApplicationBodySchema>;
