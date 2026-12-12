import * as z from 'zod';
import { idSchema, isoDateSchema } from '../common/ids.schema';
import { YEAR_END_ACTIONS, yearEndCaseIdSchema, yearEndCaseSchema, type YearEndKind } from '../memberships/membership.schema';

const memberRefSchema = z.object({ id: idSchema, name: z.string() });

export const yearEndStateSchema = z.object({
  active: z.boolean(),
  activeFrom: isoDateSchema,
  referenceDay: isoDateSchema,
});

export const yearEndResponseSchema = yearEndStateSchema.extend({ today: isoDateSchema, items: z.array(yearEndCaseSchema) });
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

export const VIOLATION_GROUPS = ['limit', 'model', 'proof'] as const;
export type ViolationGroup = (typeof VIOLATION_GROUPS)[number];

export function violationGroupOf(kind: YearEndKind): ViolationGroup {
  if (kind === 'limit-exceeded') return 'limit';
  return kind === 'proof-expiring' ? 'proof' : 'model';
}

const countSchema = z.number().int().min(0);
const violationCountsSchema = z.object({ current: countSchema, upcoming: countSchema });

export const checksSummaryResponseSchema = z.object({
  requests: z.object({ applications: countSchema.nullable(), changes: countSchema.nullable() }).nullable(),
  violations: yearEndStateSchema.extend({ limit: violationCountsSchema, model: violationCountsSchema, proof: violationCountsSchema }).nullable(),
  dataQuality: z.record(z.enum(DATA_QUALITY_KINDS), countSchema).nullable(),
  deadlines: z.object({ expired: countSchema, expiring: countSchema }).nullable(),
  honors: z.object({ year: z.number().int(), due: countSchema, withoutConsent: countSchema, proposals: countSchema }).nullable(),
  forms: z.object({ open: countSchema, expired: countSchema }).nullable(),
});
export type ChecksSummaryResponse = z.infer<typeof checksSummaryResponseSchema>;

export function totalTasks(summary: ChecksSummaryResponse): number {
  const sum = (values: readonly (number | null)[]) => values.reduce<number>((total, value) => total + (value ?? 0), 0);
  const violations = summary.violations ? VIOLATION_GROUPS.map((g) => summary.violations?.[g].current ?? 0) : [];
  const upcoming = summary.violations?.active ? VIOLATION_GROUPS.map((g) => summary.violations?.[g].upcoming ?? 0) : [];
  return sum([
    summary.requests?.applications ?? null,
    summary.requests?.changes ?? null,
    ...violations,
    ...upcoming,
    ...Object.values(summary.dataQuality ?? {}),
    summary.deadlines?.expired ?? null,
    summary.deadlines?.expiring ?? null,
    summary.honors?.due ?? null,
    summary.honors?.proposals ?? null,
    summary.forms?.open ?? null,
    summary.forms?.expired ?? null,
  ]);
}

export const memberNavCountsResponseSchema = z.object({ tasks: z.number().int().nullable() });
export type MemberNavCountsResponse = z.infer<typeof memberNavCountsResponseSchema>;
