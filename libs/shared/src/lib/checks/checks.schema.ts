import * as z from 'zod';
import { idSchema, isoDateSchema } from '../common/ids.schema';
import { YEAR_END_ACTIONS, yearEndCaseIdSchema, yearEndCaseSchema } from '../memberships/membership.schema';

const memberRefSchema = z.object({ id: idSchema, name: z.string() });

export const yearEndStateSchema = z.object({
  active: z.boolean(),
  activeFrom: isoDateSchema,
  referenceDay: isoDateSchema,
});

export const yearEndResponseSchema = yearEndStateSchema.extend({ items: z.array(yearEndCaseSchema) });
export type YearEndResponse = z.infer<typeof yearEndResponseSchema>;

export const yearEndCaseParamsSchema = z.object({ caseId: yearEndCaseIdSchema });
export type YearEndCaseParams = z.infer<typeof yearEndCaseParamsSchema>;

export const resolveYearEndBodySchema = z.object({ action: z.enum(YEAR_END_ACTIONS) });
export type ResolveYearEndBody = z.infer<typeof resolveYearEndBodySchema>;

export const DATA_QUALITY_KINDS = ['missing-fields', 'invalid-email', 'minor-without-guardian', 'no-membership', 'open-consents'] as const;
export type DataQualityKind = (typeof DATA_QUALITY_KINDS)[number];
export const REQUIRED_MEMBER_FIELDS = ['birthDate', 'entryDate', 'street', 'postalCode', 'city'] as const;
export const CHECK_TARGETS = ['master-data', 'membership', 'honors', 'privacy'] as const;
export type CheckTarget = (typeof CHECK_TARGETS)[number];

export const dataQualityResponseSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      kind: z.enum(DATA_QUALITY_KINDS),
      member: memberRefSchema,
      fields: z.array(z.enum(REQUIRED_MEMBER_FIELDS)),
      target: z.enum(CHECK_TARGETS),
    }),
  ),
});
export type DataQualityResponse = z.infer<typeof dataQualityResponseSchema>;

export const DEADLINE_KINDS = ['training-proof', 'qualification', 'criminal-record'] as const;
export const DEADLINE_STATES = ['expired', 'expiring'] as const;
export const DEADLINE_WINDOW_DAYS = 60;

export const deadlinesResponseSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      kind: z.enum(DEADLINE_KINDS),
      member: memberRefSchema,
      label: z.string().nullable(),
      dueOn: isoDateSchema,
      state: z.enum(DEADLINE_STATES),
      target: z.enum(CHECK_TARGETS),
    }),
  ),
});
export type DeadlinesResponse = z.infer<typeof deadlinesResponseSchema>;

export const checksSummaryResponseSchema = z.object({
  yearEnd: yearEndStateSchema.extend({ count: z.number().int() }),
  dataQuality: z.number().int(),
  deadlines: z.number().int(),
});
export type ChecksSummaryResponse = z.infer<typeof checksSummaryResponseSchema>;

export const memberNavCountsResponseSchema = z.object({ checks: z.number().int().nullable() });
export type MemberNavCountsResponse = z.infer<typeof memberNavCountsResponseSchema>;
