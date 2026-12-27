import * as z from 'zod';
import { idSchema, isoDateSchema } from '../common/ids.schema';
import { addYears } from '../honors/honor-engine';

export const DONATION_NOTICES = ['exemption', 'statutes'] as const;
export const donationNoticeSchema = z.enum(DONATION_NOTICES);
export type DonationNotice = z.infer<typeof donationNoticeSchema>;
export const NOTICE_VALID_YEARS: Record<DonationNotice, number> = { exemption: 5, statutes: 3 };

export const DONATION_NAME_MAX = 150;
export const DONATION_STREET_MAX = 150;
export const DONATION_POSTAL_CODE_MAX = 16;
export const DONATION_CITY_MAX = 100;
export const DONATION_TAX_OFFICE_MAX = 100;
export const DONATION_TAX_NUMBER_MAX = 30;
export const DONATION_PERIOD_MAX = 20;
export const DONATION_PURPOSES_MAX = 300;
export const DONATION_SIGNER_MAX = 100;
export const ASSESSMENT_PERIOD_PATTERN = /^\d{4}(\s?(bis|-|–)\s?\d{4})?$/;

const text = (max: number) => z.string().trim().min(1).max(max);

export const donationPartySchema = z.object({
  name: text(DONATION_NAME_MAX),
  street: text(DONATION_STREET_MAX),
  postalCode: text(DONATION_POSTAL_CODE_MAX),
  city: text(DONATION_CITY_MAX),
});
export type DonationParty = z.infer<typeof donationPartySchema>;

export const partialDonationPartySchema = z.object({
  name: text(DONATION_NAME_MAX).nullable(),
  street: text(DONATION_STREET_MAX).nullable(),
  postalCode: text(DONATION_POSTAL_CODE_MAX).nullable(),
  city: text(DONATION_CITY_MAX).nullable(),
});
export type PartialDonationParty = z.infer<typeof partialDonationPartySchema>;

export const donationSettingsSchema = z.object({
  issuer: partialDonationPartySchema,
  notice: donationNoticeSchema.nullable(),
  noticeOn: isoDateSchema.nullable(),
  taxOffice: text(DONATION_TAX_OFFICE_MAX).nullable(),
  taxNumber: text(DONATION_TAX_NUMBER_MAX).nullable(),
  assessmentPeriod: text(DONATION_PERIOD_MAX).regex(ASSESSMENT_PERIOD_PATTERN).nullable(),
  purposes: text(DONATION_PURPOSES_MAX).nullable(),
  feesExcluded: z.boolean(),
  signer: text(DONATION_SIGNER_MAX).nullable(),
  signerRole: text(DONATION_SIGNER_MAX).nullable(),
});
export type DonationSettings = z.infer<typeof donationSettingsSchema>;

export const EMPTY_DONATION_SETTINGS: DonationSettings = {
  issuer: { name: null, street: null, postalCode: null, city: null },
  notice: null,
  noticeOn: null,
  taxOffice: null,
  taxNumber: null,
  assessmentPeriod: null,
  purposes: null,
  feesExcluded: true,
  signer: null,
  signerRole: null,
};

export const DONATION_PROBLEMS = ['issuer', 'notice', 'noticeOn', 'taxOffice', 'taxNumber', 'assessmentPeriod', 'purposes', 'signer', 'expired'] as const;
export const donationProblemSchema = z.enum(DONATION_PROBLEMS);
export type DonationProblem = z.infer<typeof donationProblemSchema>;

export function donationIssuer(settings: DonationSettings, legalIssuer: DonationParty | null): DonationParty | null {
  if (legalIssuer) return legalIssuer;
  const own = donationPartySchema.safeParse(settings.issuer);
  return own.success ? own.data : null;
}

export const noticeValidThrough = ({ notice, noticeOn }: Pick<DonationSettings, 'notice' | 'noticeOn'>): string | null => (notice && noticeOn ? addYears(noticeOn, NOTICE_VALID_YEARS[notice]) : null);

export function donationProblems(settings: DonationSettings, issuer: DonationParty | null, today: string): DonationProblem[] {
  const problems: DonationProblem[] = issuer ? [] : ['issuer'];
  for (const field of ['notice', 'noticeOn', 'taxOffice', 'taxNumber', 'purposes', 'signer'] as const) if (!settings[field]) problems.push(field);
  if (settings.notice === 'exemption' && !settings.assessmentPeriod) problems.push('assessmentPeriod');
  const validThrough = noticeValidThrough(settings);
  if (validThrough && validThrough < today) problems.push('expired');
  return problems;
}

export const donationCertificateDraftResponseSchema = z.object({
  donor: partialDonationPartySchema,
  amountCents: z.number().int(),
  donatedOn: isoDateSchema,
  problems: z.array(donationProblemSchema),
  replaces: z.object({ id: idSchema, issuedOn: isoDateSchema }).nullable(),
});
export type DonationCertificateDraftResponse = z.infer<typeof donationCertificateDraftResponseSchema>;

export const createDonationCertificateBodySchema = z.object({ donor: donationPartySchema, replacesId: idSchema.nullable() });
export type CreateDonationCertificateBody = z.infer<typeof createDonationCertificateBodySchema>;

export const donationCertificateSchema = z.object({
  id: idSchema,
  fileName: z.string(),
  mime: z.string(),
  issuedOn: isoDateSchema,
  valid: z.boolean(),
});
export type DonationCertificate = z.infer<typeof donationCertificateSchema>;
