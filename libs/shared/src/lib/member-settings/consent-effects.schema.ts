import * as z from 'zod';

export const CONSENT_EFFECTS = ['photo-list', 'birthday-list', 'federation-transfer', 'email', 'account-access'] as const;
export const consentEffectSchema = z.enum(CONSENT_EFFECTS);
export type ConsentEffect = z.infer<typeof consentEffectSchema>;

export const consentDecisionSchema = z.enum(['granted', 'revoked']);
export type ConsentDecision = z.infer<typeof consentDecisionSchema>;

export const consentFormSchema = z.enum(['online', 'paper', 'form-code', 'import']);
export type ConsentForm = z.infer<typeof consentFormSchema>;
