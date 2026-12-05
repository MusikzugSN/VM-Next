import * as z from 'zod';
import { idSchema, isoDateSchema } from '../common/ids.schema';

export const MEMBER_LIMITS = {
  name: 100,
  email: 255,
  phone: 64,
  street: 255,
  postalCode: 16,
  city: 100,
  relation: 100,
  guardians: 5,
  emergencyContacts: 5,
  ensembles: 20,
  deviationReason: 500,
  search: 100,
} as const;

export const MEMBER_GENDERS = ['female', 'male', 'diverse'] as const;
export const memberGenderSchema = z.enum(MEMBER_GENDERS);
export type MemberGender = z.infer<typeof memberGenderSchema>;

const requiredText = (max: number) => z.string().trim().min(1).max(max);
const optionalText = (max: number) => requiredText(max).nullable();

export const memberMasterFieldsSchema = z.object({
  firstName: requiredText(MEMBER_LIMITS.name),
  lastName: requiredText(MEMBER_LIMITS.name),
  birthDate: isoDateSchema.nullable(),
  gender: memberGenderSchema.nullable(),
  email: z.email().max(MEMBER_LIMITS.email).nullable(),
  phone: optionalText(MEMBER_LIMITS.phone),
  mobile: optionalText(MEMBER_LIMITS.phone).default(null),
  street: optionalText(MEMBER_LIMITS.street),
  postalCode: optionalText(MEMBER_LIMITS.postalCode),
  city: optionalText(MEMBER_LIMITS.city),
  entryDate: isoDateSchema.nullable(),
});
export type MemberMasterFields = z.infer<typeof memberMasterFieldsSchema>;

export const guardianInputSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('member'), memberId: idSchema }),
  z.object({
    kind: z.literal('person'),
    firstName: requiredText(MEMBER_LIMITS.name),
    lastName: requiredText(MEMBER_LIMITS.name),
    phone: optionalText(MEMBER_LIMITS.phone),
    email: z.email().max(MEMBER_LIMITS.email).nullable(),
    street: optionalText(MEMBER_LIMITS.street).default(null),
    postalCode: optionalText(MEMBER_LIMITS.postalCode).default(null),
    city: optionalText(MEMBER_LIMITS.city).default(null),
  }),
]);
export type GuardianInput = z.infer<typeof guardianInputSchema>;

export const emergencyContactSchema = z.object({
  name: requiredText(MEMBER_LIMITS.name * 2),
  phone: requiredText(MEMBER_LIMITS.phone),
  relation: optionalText(MEMBER_LIMITS.relation),
});
export type EmergencyContact = z.infer<typeof emergencyContactSchema>;

export const statusRefSchema = z.object({ key: z.string(), name: z.string() });
export type StatusRef = z.infer<typeof statusRefSchema>;

export const memberParamsSchema = z.object({ memberId: idSchema });
export type MemberParams = z.infer<typeof memberParamsSchema>;
