import * as z from 'zod';

export const MEMBER_NUMBER_LIMITS = {
  prefix: 16,
  minDigits: 1,
  maxDigits: 10,
  maxNext: 999_999_999,
} as const;

export const memberNumberSettingsSchema = z.object({
  prefix: z
    .string()
    .regex(/^[A-Za-z0-9./-]*$/)
    .max(MEMBER_NUMBER_LIMITS.prefix),
  digits: z.number().int().min(MEMBER_NUMBER_LIMITS.minDigits).max(MEMBER_NUMBER_LIMITS.maxDigits),
  nextNumber: z.number().int().min(1).max(MEMBER_NUMBER_LIMITS.maxNext),
});
export type MemberNumberSettings = z.infer<typeof memberNumberSettingsSchema>;

export const memberNumberSettingsResponseSchema = memberNumberSettingsSchema.extend({ example: z.string() });
export type MemberNumberSettingsResponse = z.infer<typeof memberNumberSettingsResponseSchema>;

export function formatMemberNumber(settings: Pick<MemberNumberSettings, 'prefix' | 'digits'>, value: number): string {
  return `${settings.prefix}${String(value).padStart(settings.digits, '0')}`;
}
