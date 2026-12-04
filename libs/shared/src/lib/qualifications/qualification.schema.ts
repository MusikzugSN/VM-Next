import * as z from 'zod';
import { idSchema, isoDateSchema, shortNameSchema } from '../common/ids.schema';
import { addMonths } from '../members/member-dates';

export const QUALIFICATION_LIMITS = {
  category: 100,
  months: 240,
  types: 200,
  perMember: 100,
  inspectedBy: 200,
} as const;

export const CRIMINAL_RECORD_RESUBMIT_YEARS = 5;
export const DEFAULT_REMINDER_MONTHS = 2;

export const QUALIFICATION_STATES = ['valid', 'expiring', 'expired'] as const;
export type QualificationState = (typeof QUALIFICATION_STATES)[number];

export function qualificationStateOn(validUntil: string | null, reminderMonths: number | null, today: string): QualificationState {
  if (validUntil === null) return 'valid';
  if (validUntil < today) return 'expired';
  return addMonths(today, reminderMonths ?? DEFAULT_REMINDER_MONTHS) >= validUntil ? 'expiring' : 'valid';
}

export function latestPerType<T extends { typeId: string; validUntil: string | null }>(rows: readonly T[], keyOf: (row: T) => string = (row) => row.typeId): T[] {
  const latest = new Map<string, T>();
  for (const row of rows) {
    const key = keyOf(row);
    const current = latest.get(key);
    if (!current || (current.validUntil !== null && (row.validUntil === null || row.validUntil > current.validUntil))) latest.set(key, row);
  }
  return [...latest.values()];
}

export function qualificationHints(rows: readonly { typeId: string; validUntil: string | null; reminderMonths: number | null }[], today: string): ('qualification-expiring' | 'qualification-expired')[] {
  const states = new Set(latestPerType(rows).map((r) => qualificationStateOn(r.validUntil, r.reminderMonths, today)));
  return [...(states.has('expired') ? ['qualification-expired' as const] : []), ...(states.has('expiring') ? ['qualification-expiring' as const] : [])];
}

const monthsSchema = z.number().int().min(1).max(QUALIFICATION_LIMITS.months);

export const qualificationTypeSchema = z.object({
  id: idSchema,
  name: z.string(),
  category: z.string(),
  expires: z.boolean(),
  validityMonths: z.number().int().nullable(),
  reminderMonths: z.number().int().nullable(),
  archived: z.boolean(),
  memberCount: z.number().int(),
});
export type QualificationType = z.infer<typeof qualificationTypeSchema>;

export const qualificationTypesResponseSchema = z.object({ items: z.array(qualificationTypeSchema) });
export type QualificationTypesResponse = z.infer<typeof qualificationTypesResponseSchema>;

export const saveQualificationTypeBodySchema = z
  .object({
    id: idSchema.nullable(),
    name: shortNameSchema,
    category: z.string().trim().min(1).max(QUALIFICATION_LIMITS.category),
    expires: z.boolean(),
    validityMonths: monthsSchema.nullable(),
    reminderMonths: monthsSchema.nullable(),
  })
  .refine((body) => !body.expires || body.validityMonths !== null, { path: ['validityMonths'], message: 'validity required' });
export type SaveQualificationTypeBody = z.infer<typeof saveQualificationTypeBodySchema>;

export const qualificationTypeParamsSchema = z.object({ typeId: idSchema });
export type QualificationTypeParams = z.infer<typeof qualificationTypeParamsSchema>;

export const memberQualificationSchema = z.object({
  id: idSchema,
  type: z.object({ id: idSchema, name: z.string(), category: z.string() }),
  acquiredOn: isoDateSchema,
  validUntil: isoDateSchema.nullable(),
  state: z.enum(QUALIFICATION_STATES),
});
export type MemberQualification = z.infer<typeof memberQualificationSchema>;

export const memberQualificationsResponseSchema = z.object({
  items: z.array(memberQualificationSchema),
  types: z.array(z.object({ id: idSchema, name: z.string(), category: z.string(), expires: z.boolean(), validityMonths: z.number().int().nullable() })),
  today: isoDateSchema,
});
export type MemberQualificationsResponse = z.infer<typeof memberQualificationsResponseSchema>;

const qualificationDatesSchema = z.object({ acquiredOn: isoDateSchema, validUntil: isoDateSchema.nullable() });

export const addQualificationBodySchema = qualificationDatesSchema
  .extend({ typeId: idSchema })
  .refine((body) => body.validUntil === null || body.validUntil >= body.acquiredOn, { path: ['validUntil'], message: 'before acquiredOn' });
export type AddQualificationBody = z.infer<typeof addQualificationBodySchema>;

export const updateQualificationBodySchema = qualificationDatesSchema.refine((body) => body.validUntil === null || body.validUntil >= body.acquiredOn, {
  path: ['validUntil'],
  message: 'before acquiredOn',
});
export type UpdateQualificationBody = z.infer<typeof updateQualificationBodySchema>;

export const memberQualificationParamsSchema = z.object({ memberId: idSchema, qualificationId: idSchema });
export type MemberQualificationParams = z.infer<typeof memberQualificationParamsSchema>;

export const criminalRecordNotesResponseSchema = z.object({
  allowed: z.boolean(),
  items: z.array(
    z.object({
      id: idSchema,
      inspectedOn: isoDateSchema,
      inspectedBy: z.string(),
      issuedOn: isoDateSchema,
      resubmitOn: isoDateSchema,
      recordedBy: z.string().nullable(),
    }),
  ),
  today: isoDateSchema,
});
export type CriminalRecordNotesResponse = z.infer<typeof criminalRecordNotesResponseSchema>;

export const addCriminalRecordNoteBodySchema = z
  .object({
    inspectedOn: isoDateSchema,
    inspectedBy: z.string().trim().min(1).max(QUALIFICATION_LIMITS.inspectedBy),
    issuedOn: isoDateSchema,
    resubmitOn: isoDateSchema,
  })
  .refine((body) => body.issuedOn <= body.inspectedOn, { path: ['issuedOn'], message: 'issued after inspection' })
  .refine((body) => body.resubmitOn > body.issuedOn, { path: ['resubmitOn'], message: 'resubmit before issue' });
export type AddCriminalRecordNoteBody = z.infer<typeof addCriminalRecordNoteBodySchema>;
