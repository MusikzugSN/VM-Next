import * as z from 'zod';
import { isoDateSchema, isoDateTimeSchema } from '../common/ids.schema';

export const legalDocumentSchema = z.enum(['imprint', 'privacy']);
export type LegalDocument = z.infer<typeof legalDocumentSchema>;

export const legalModeSchema = z.enum(['link', 'generated']);
export type LegalMode = z.infer<typeof legalModeSchema>;

export const germanStateSchema = z.enum([
  'BW', 'BY', 'BE', 'BB', 'HB', 'HH', 'HE', 'MV', 'NI', 'NW', 'RP', 'SL', 'SN', 'ST', 'SH', 'TH',
]);
export type GermanState = z.infer<typeof germanStateSchema>;

export const legalModuleKeySchema = z.enum(['base', 'library', 'print-service', 'members', 'accounting', 'notifications']);
export type LegalModuleKey = z.infer<typeof legalModuleKeySchema>;

export const legalTemplateVersionSchema = z.number().int().min(1);

export const PO_BOX_PATTERN = /\bpostf(?:ach|\.)|(?:^|\s)pf\b\.?|\bp\.?\s?o\.?\s?box\b/i;

const text = (max: number) => z.string().trim().min(1).max(max);
const nullableText = (max: number) => text(max).nullable();

export const streetSchema = text(200).refine((v) => !PO_BOX_PATTERN.test(v), { message: 'po_box' });

export const postalCodeSchema = z.string().trim().regex(/^\d{5}$/);

export const phoneSchema = z
  .string()
  .trim()
  .max(40)
  .regex(/^\+?[\d\s/()-]+$/)
  .refine((v) => v.replace(/\D/g, '').length >= 6, { message: 'too_short' });

export const EEA_COUNTRY_CODES = [
  'DE', 'AT', 'BE', 'BG', 'CY', 'CZ', 'DK', 'EE', 'ES', 'FI', 'FR', 'GR', 'HR', 'HU', 'IE', 'IT', 'LT', 'LU', 'LV', 'MT', 'NL', 'PL', 'PT',
  'RO', 'SE', 'SI', 'SK', 'IS', 'LI', 'NO',
] as const;

export const countryCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{2}$/)
  .refine((v) => (EEA_COUNTRY_CODES as readonly string[]).includes(v), { message: 'not_eea' });

export const legalAddressSchema = z.object({
  street: streetSchema.nullable(),
  postalCode: postalCodeSchema.nullable(),
  city: nullableText(100),
});
export type LegalAddress = z.infer<typeof legalAddressSchema>;

export const legalPersonSchema = z.object({
  name: text(100),
  role: text(100),
  address: legalAddressSchema.nullable().default(null),
  email: z.email().max(200).nullable().default(null),
  phone: phoneSchema.nullable().default(null),
});
export type LegalPerson = z.infer<typeof legalPersonSchema>;

export const legalDepartmentSchema = z.object({
  name: nullableText(200),
  email: z.email().max(200).nullable(),
  phone: phoneSchema.nullable(),
  contacts: z.array(legalPersonSchema).max(10),
});
export type LegalDepartment = z.infer<typeof legalDepartmentSchema>;

const blankValue = (v: string | null | undefined) => v === null || v === undefined || v.trim() === '';

export function isCompleteAddress(a: LegalAddress | null | undefined): boolean {
  return !!a && !blankValue(a.street) && !blankValue(a.postalCode) && !blankValue(a.city);
}

export function hasAnyAddressPart(a: LegalAddress | null | undefined): boolean {
  return !!a && (!blankValue(a.street) || !blankValue(a.postalCode) || !blankValue(a.city));
}

export function isCompleteContact(p: Pick<LegalPerson, 'address' | 'email' | 'phone'>): boolean {
  return isCompleteAddress(p.address) && !blankValue(p.email) && !blankValue(p.phone);
}

export interface ContactGaps {
  address: boolean;
  email: boolean;
  phone: boolean;
}

export function contactGaps(
  unit: { address: LegalAddress | null; email: string | null; phone: string | null },
  persons: readonly LegalPerson[],
): ContactGaps {
  return {
    address: !hasAnyAddressPart(unit.address) && !persons.some((p) => isCompleteAddress(p.address)),
    email: blankValue(unit.email) && !persons.some((p) => !blankValue(p.email)),
    phone: blankValue(unit.phone) && !persons.some((p) => !blankValue(p.phone)),
  };
}

export const imprintDataSchema = z.object({
  legalName: nullableText(200),
  address: legalAddressSchema,
  representatives: z.array(legalPersonSchema).max(10),
  email: z.email().max(200).nullable(),
  phone: phoneSchema.nullable(),
  isRegistered: z.boolean(),
  registerCourt: nullableText(100),
  registerNumber: nullableText(50),
  vatId: z.string().trim().toUpperCase().regex(/^[A-Z]{2}[A-Z0-9]{2,12}$/).nullable(),
  contentResponsible: z
    .object({ name: nullableText(100), address: legalAddressSchema })
    .nullable(),
  department: legalDepartmentSchema.nullable().default(null),
});
export type ImprintData = z.infer<typeof imprintDataSchema>;

export const legalOperatorSchema = z.enum(['self', 'provider']);
export type LegalOperator = z.infer<typeof legalOperatorSchema>;

export const hostingOperatorSchema = z.enum(['self', 'rented', 'provider']);
export type HostingOperator = z.infer<typeof hostingOperatorSchema>;

export const legalProviderSchema = z.object({
  name: nullableText(200),
  address: nullableText(300),
});
export type LegalProvider = z.infer<typeof legalProviderSchema>;

export const privacyDataSchema = z.object({
  dataProtectionOfficer: z.object({ name: nullableText(100), contact: nullableText(300) }).nullable(),
  hosting: z.object({
    operator: hostingOperatorSchema.nullable(),
    provider: legalProviderSchema.nullable(),
    serverCountry: countryCodeSchema.nullable(),
    dpaConcluded: z.boolean().nullable(),
  }),
  identityServer: z.object({
    operator: legalOperatorSchema.nullable(),
    provider: legalProviderSchema.nullable(),
    serverCountry: countryCodeSchema.nullable(),
  }),
  serverLogRetentionDays: z.number().int().min(0).max(3650).nullable(),
  backupRetentionDays: z.number().int().min(0).max(3650).nullable(),
  state: germanStateSchema.nullable(),
  additionalText: z.string().trim().max(10000).nullable(),
});
export type PrivacyData = z.infer<typeof privacyDataSchema>;

export const legalDocumentSettingsSchema = z.object({
  mode: legalModeSchema.nullable(),
  url: z.url({ protocol: /^https?$/ }).max(500).nullable(),
});
export type LegalDocumentSettings = z.infer<typeof legalDocumentSettingsSchema>;

export const legalMissingFieldSchema = z.enum([
  'mode',
  'url',
  'imprint.legalName',
  'imprint.address.street',
  'imprint.address.postalCode',
  'imprint.address.city',
  'imprint.representatives',
  'imprint.contact.address',
  'imprint.contact.email',
  'imprint.contact.phone',
  'imprint.department.name',
  'imprint.department.contact.address',
  'imprint.department.contact.email',
  'imprint.department.contact.phone',
  'imprint.registerCourt',
  'imprint.registerNumber',
  'imprint.contentResponsible.name',
  'imprint.contentResponsible.address',
  'privacy.dataProtectionOfficer.name',
  'privacy.dataProtectionOfficer.contact',
  'privacy.hosting.operator',
  'privacy.hosting.provider.name',
  'privacy.hosting.provider.address',
  'privacy.hosting.serverCountry',
  'privacy.hosting.dpaConcluded',
  'privacy.identityServer.operator',
  'privacy.identityServer.provider.name',
  'privacy.identityServer.provider.address',
  'privacy.identityServer.serverCountry',
  'privacy.serverLogRetentionDays',
  'privacy.backupRetentionDays',
  'privacy.state',
  'privacy.supervisoryAuthority',
]);
export type LegalMissingField = z.infer<typeof legalMissingFieldSchema>;

export const legalDocumentStatusSchema = z.enum(['not-configured', 'incomplete', 'published']);
export type LegalDocumentStatus = z.infer<typeof legalDocumentStatusSchema>;

export const legalTemplateStateSchema = z.object({
  acceptedVersion: legalTemplateVersionSchema.nullable(),
  acceptedAt: isoDateTimeSchema.nullable(),
  availableVersion: legalTemplateVersionSchema,
  availableDate: isoDateSchema,
  updateAvailable: z.boolean(),
});
export type LegalTemplateState = z.infer<typeof legalTemplateStateSchema>;

const legalDocumentStateSchema = legalDocumentSettingsSchema.extend({
  status: legalDocumentStatusSchema,
  missingFields: z.array(legalMissingFieldSchema),
  template: legalTemplateStateSchema,
});

export const legalWarningSchema = z.enum(['hosting-without-dpa']);
export type LegalWarning = z.infer<typeof legalWarningSchema>;

export const legalSettingsResponseSchema = z.object({
  imprint: legalDocumentStateSchema,
  privacy: legalDocumentStateSchema,
  imprintData: imprintDataSchema,
  privacyData: privacyDataSchema,
  activeModules: z.array(legalModuleKeySchema),
  warnings: z.array(legalWarningSchema),
  updatedAt: isoDateTimeSchema.nullable(),
});
export type LegalSettingsResponse = z.infer<typeof legalSettingsResponseSchema>;

export const updateLegalSettingsBodySchema = z.object({
  imprint: legalDocumentSettingsSchema,
  privacy: legalDocumentSettingsSchema,
  imprintData: imprintDataSchema,
  privacyData: privacyDataSchema,
});
export type UpdateLegalSettingsBody = z.infer<typeof updateLegalSettingsBodySchema>;

export const legalPreviewBodySchema = updateLegalSettingsBodySchema
  .pick({ imprintData: true, privacyData: true })
  .extend({
    document: legalDocumentSchema,
    templateVersion: z.enum(['accepted', 'available']).default('accepted'),
  });
export type LegalPreviewBody = z.infer<typeof legalPreviewBodySchema>;

export const legalPreviewResponseSchema = z.object({
  html: z.string(),
  templateVersion: legalTemplateVersionSchema,
  templateDate: isoDateSchema,
  missingFields: z.array(legalMissingFieldSchema),
});
export type LegalPreviewResponse = z.infer<typeof legalPreviewResponseSchema>;

export const acceptLegalTemplateBodySchema = z.object({
  document: legalDocumentSchema,
  version: legalTemplateVersionSchema,
});
export type AcceptLegalTemplateBody = z.infer<typeof acceptLegalTemplateBodySchema>;

export const legalStatusResponseSchema = z.object({
  imprint: legalDocumentStatusSchema,
  privacy: legalDocumentStatusSchema,
  templateUpdateAvailable: z.boolean(),
});
export type LegalStatusResponse = z.infer<typeof legalStatusResponseSchema>;

export const publicLegalDocumentResponseSchema = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('link'), url: z.url() }),
  z.object({
    mode: z.literal('generated'),
    html: z.string(),
    asOf: isoDateSchema,
    templateVersion: legalTemplateVersionSchema,
  }),
  z.object({ mode: z.literal('unavailable') }),
]);
export type PublicLegalDocumentResponse = z.infer<typeof publicLegalDocumentResponseSchema>;

export const legalLinkSchema = z.object({
  kind: z.enum(['external', 'internal']),
  href: z.string(),
});
export type LegalLink = z.infer<typeof legalLinkSchema>;

export const EMPTY_IMPRINT_DATA: ImprintData = {
  legalName: null,
  address: { street: null, postalCode: null, city: null },
  representatives: [],
  email: null,
  phone: null,
  isRegistered: true,
  registerCourt: null,
  registerNumber: null,
  vatId: null,
  contentResponsible: null,
  department: null,
};

export const EMPTY_PRIVACY_DATA: PrivacyData = {
  dataProtectionOfficer: null,
  hosting: { operator: null, provider: null, serverCountry: null, dpaConcluded: null },
  identityServer: { operator: null, provider: null, serverCountry: null },
  serverLogRetentionDays: null,
  backupRetentionDays: null,
  state: null,
  additionalText: null,
};
