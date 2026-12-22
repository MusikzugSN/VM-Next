import * as z from 'zod';
import { dataQualityResponseSchema, deadlinesResponseSchema } from '../checks/checks.schema';
import { idSchema, isoDateSchema } from '../common/ids.schema';
import { QUALIFICATION_STATES } from '../qualifications/qualification.schema';

export const REPORT_KEYS = ['development', 'age-structure', 'voting-list', 'birthdays-anniversaries', 'association-stats', 'qualifications', 'data-quality'] as const;
export const reportKeySchema = z.enum(REPORT_KEYS);
export type ReportKey = z.infer<typeof reportKeySchema>;

export const REPORT_GROUPS = ['agm', 'federation', 'admin'] as const;
export type ReportGroup = (typeof REPORT_GROUPS)[number];

export const REPORT_GROUP_OF: Record<ReportKey, ReportGroup> = {
  development: 'agm',
  'age-structure': 'agm',
  'voting-list': 'agm',
  'birthdays-anniversaries': 'agm',
  'association-stats': 'federation',
  qualifications: 'admin',
  'data-quality': 'admin',
};

export const REPORT_FORMATS = ['pdf', 'xlsx'] as const;
export const REPORT_GENDERS = ['female', 'male', 'diverse', 'unknown'] as const;
export type ReportGender = (typeof REPORT_GENDERS)[number];

const year = z.coerce.number().int().min(1900).max(2200);
const count = z.number().int().min(0);
const memberRefSchema = z.object({ id: idSchema, name: z.string() });

export const genderCountsSchema = z.object({ female: count, male: count, diverse: count, unknown: count });
export type GenderCounts = z.infer<typeof genderCountsSchema>;

export const ageGroupSchema = z.object({ min: z.number().int().min(0), max: z.number().int().min(0).nullable() });

export const reportCatalogResponseSchema = z.object({
  items: z.array(z.object({ key: reportKeySchema, group: z.enum(REPORT_GROUPS) })),
  complete: z.boolean(),
  canHonors: z.boolean(),
});
export type ReportCatalogResponse = z.infer<typeof reportCatalogResponseSchema>;

export const reportParamsSchema = z.object({ report: reportKeySchema });
export type ReportParams = z.infer<typeof reportParamsSchema>;

export const reportYearQuerySchema = z.object({ year });
export type ReportYearQuery = z.infer<typeof reportYearQuerySchema>;
export const reportDateQuerySchema = z.object({ date: isoDateSchema });
export type ReportDateQuery = z.infer<typeof reportDateQuerySchema>;

export const reportExportQuerySchema = z.object({
  format: z.enum(REPORT_FORMATS),
  year: year.optional(),
  date: isoDateSchema.optional(),
});
export type ReportExportQuery = z.infer<typeof reportExportQuerySchema>;

export const associationStatsResponseSchema = z.object({
  complete: z.boolean(),
  date: isoDateSchema,
  groups: z.array(z.object({ group: ageGroupSchema, active: genderCountsSchema, passive: genderCountsSchema, total: count })),
  withoutBirthDate: z.object({ active: genderCountsSchema, passive: genderCountsSchema, total: count }),
  totals: z.object({ active: genderCountsSchema, passive: genderCountsSchema, total: count }),
});
export type AssociationStatsResponse = z.infer<typeof associationStatsResponseSchema>;

export const developmentResponseSchema = z.object({
  complete: z.boolean(),
  year: z.number().int(),
  startCount: count,
  endCount: count,
  entries: count,
  withoutEntryDate: z.number().int(),
  exits: count,
  deaths: count,
  net: z.number().int(),
  exitReasons: z.array(z.object({ key: z.string().nullable(), name: z.string().nullable(), count })),
});
export type DevelopmentResponse = z.infer<typeof developmentResponseSchema>;

export const ageStructureResponseSchema = z.object({
  complete: z.boolean(),
  date: isoDateSchema,
  groups: z.array(z.object({ group: ageGroupSchema, counts: genderCountsSchema, total: count })),
  withoutBirthDate: count,
  averageAge: z.number().nullable(),
  youngest: z.number().int().nullable(),
  oldest: z.number().int().nullable(),
});
export type AgeStructureResponse = z.infer<typeof ageStructureResponseSchema>;

export const BIRTHDAY_KINDS = ['birthday', 'anniversary'] as const;
export const birthdaysResponseSchema = z.object({
  complete: z.boolean(),
  year: z.number().int(),
  items: z.array(z.object({ member: memberRefSchema, kind: z.enum(BIRTHDAY_KINDS), on: isoDateSchema, years: z.number().int() })),
  withoutConsent: count,
});
export type BirthdaysResponse = z.infer<typeof birthdaysResponseSchema>;

export const VOTING_EXCLUSIONS = ['status', 'age', 'no-birth-date'] as const;
export const votingListResponseSchema = z.object({
  complete: z.boolean(),
  date: isoDateSchema,
  minAge: z.number().int(),
  items: z.array(z.object({ member: memberRefSchema, status: z.string(), birthDate: isoDateSchema.nullable() })),
  notListed: z.array(z.object({ reason: z.enum(VOTING_EXCLUSIONS), count })),
});
export type VotingListResponse = z.infer<typeof votingListResponseSchema>;

export const qualificationsReportResponseSchema = z.object({
  complete: z.boolean(),
  date: isoDateSchema,
  items: z.array(z.object({ member: memberRefSchema, qualification: z.string(), acquiredOn: isoDateSchema, validUntil: isoDateSchema.nullable(), state: z.enum(QUALIFICATION_STATES) })),
  criminalRecords: z.array(z.object({ member: memberRefSchema, inspectedOn: isoDateSchema, resubmitOn: isoDateSchema, state: z.enum(QUALIFICATION_STATES) })).nullable(),
});
export type QualificationsReportResponse = z.infer<typeof qualificationsReportResponseSchema>;

export const dataQualityReportResponseSchema = z.object({
  complete: z.boolean(),
  quality: dataQualityResponseSchema.shape.items,
  expired: deadlinesResponseSchema.shape.items,
});
export type DataQualityReportResponse = z.infer<typeof dataQualityReportResponseSchema>;
