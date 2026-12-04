import * as z from 'zod';
import { idParam, idSchema, isoDateSchema, shortNameSchema } from '../common/ids.schema';

export const STATUTE_LIMITS = {
  models: 30,
  statuses: 20,
  exitReasons: 30,
  note: 200,
  url: 500,
  federationName: 200,
  feeCents: 10_000_000,
  groupSize: 20,
  noticeAmount: 24,
  age: 99,
  proofMonths: 120,
  ageGroups: 12,
} as const;

export const DEFAULT_FEDERATION_AGE_GROUPS = [18, 27, 40, 60] as const;

export const EXITED_STATUS_KEY = 'exited';

export const statuteKeySchema = z.string().regex(/^[a-z0-9][a-z0-9-]{0,39}$/);

const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

export const monthDaySchema = z
  .string()
  .regex(/^\d{2}-\d{2}$/)
  .refine((value) => {
    const [month, day] = value.split('-').map(Number);
    return month >= 1 && month <= 12 && day >= 1 && day <= DAYS_IN_MONTH[month - 1];
  }, 'invalid month-day');

const httpUrlSchema = z.url({ protocol: /^https?$/ }).max(STATUTE_LIMITS.url);

export const membershipModelSchema = z.object({
  key: statuteKeySchema,
  name: shortNameSchema,
  annualFeeCents: z.number().int().min(0).max(STATUTE_LIMITS.feeCents).nullable(),
  feeIsMinimum: z.boolean(),
  dueOn: monthDaySchema.nullable(),
  group: z
    .object({
      maxAdults: z.number().int().min(1).max(STATUTE_LIMITS.groupSize),
      maxChildren: z.number().int().min(0).max(STATUTE_LIMITS.groupSize),
    })
    .nullable(),
  untilAge: z.number().int().min(1).max(STATUTE_LIMITS.age).nullable().default(null),
  successorKey: statuteKeySchema.nullable().default(null),
});
export type MembershipModel = z.infer<typeof membershipModelSchema>;

export const memberStatusSchema = z.object({
  key: statuteKeySchema,
  name: shortNameSchema,
  countsAsActive: z.boolean(),
  canVote: z.boolean(),
});
export type MemberStatus = z.infer<typeof memberStatusSchema>;

export const exitReasonSchema = z.object({ key: statuteKeySchema, name: shortNameSchema });
export type ExitReason = z.infer<typeof exitReasonSchema>;

export const NOTICE_UNITS = ['weeks', 'months'] as const;
export const NOTICE_UNTIL = ['any-day', 'month-end', 'quarter-end', 'half-year-end', 'year-end'] as const;

export const noticePeriodSchema = z.object({
  amount: z.number().int().min(0).max(STATUTE_LIMITS.noticeAmount),
  unit: z.enum(NOTICE_UNITS),
  until: z.enum(NOTICE_UNTIL),
});
export type NoticePeriod = z.infer<typeof noticePeriodSchema>;

export const ageLimitsSchema = z.object({
  childUntil: z.number().int().min(0).max(STATUTE_LIMITS.age),
  trainingUntil: z.number().int().min(0).max(STATUTE_LIMITS.age),
  referenceDate: monthDaySchema,
  trainingProofMonths: z.number().int().min(1).max(STATUTE_LIMITS.proofMonths),
});
export type AgeLimits = z.infer<typeof ageLimitsSchema>;

export const votingRuleSchema = z.object({ minAge: z.number().int().min(0).max(STATUTE_LIMITS.age) });

export const FEDERATION_FIELDS = ['name', 'birthDate', 'entryDate', 'status', 'address', 'instrument'] as const;
export const federationFieldSchema = z.enum(FEDERATION_FIELDS);
export type FederationField = z.infer<typeof federationFieldSchema>;

export const federationSchema = z.object({
  name: z.string().trim().min(1).max(STATUTE_LIMITS.federationName).nullable(),
  automaticMembership: z.boolean(),
  reportedFields: z.array(federationFieldSchema).max(FEDERATION_FIELDS.length),
  ageGroups: z
    .array(z.number().int().min(0).max(STATUTE_LIMITS.age))
    .max(STATUTE_LIMITS.ageGroups)
    .default([...DEFAULT_FEDERATION_AGE_GROUPS]),
});
export type Federation = z.infer<typeof federationSchema>;

export const statuteLinksSchema = z.object({
  statuteUrl: httpUrlSchema.nullable(),
  feeRulesUrl: httpUrlSchema.nullable(),
});

function duplicateKeys(items: readonly { key: string }[]): number[] {
  const seen = new Set<string>();
  return items.flatMap((item, index) => {
    if (seen.has(item.key)) return [index];
    seen.add(item.key);
    return [];
  });
}

export const statuteContentSchema = z
  .object({
    models: z.array(membershipModelSchema).min(1).max(STATUTE_LIMITS.models),
    ageLimits: ageLimitsSchema,
    statuses: z.array(memberStatusSchema).min(1).max(STATUTE_LIMITS.statuses),
    notice: noticePeriodSchema,
    exitReasons: z.array(exitReasonSchema).max(STATUTE_LIMITS.exitReasons),
    voting: votingRuleSchema,
    federation: federationSchema,
    links: statuteLinksSchema,
  })
  .superRefine((content, ctx) => {
    for (const list of ['models', 'statuses', 'exitReasons'] as const) {
      for (const index of duplicateKeys(content[list])) {
        ctx.addIssue({ code: 'custom', path: [list, index, 'key'], message: 'duplicate key' });
      }
    }
    content.models.forEach((model, index) => {
      if (model.successorKey !== null && (model.successorKey === model.key || !content.models.some((m) => m.key === model.successorKey))) {
        ctx.addIssue({ code: 'custom', path: ['models', index, 'successorKey'], message: 'unknown successor' });
      }
    });
    if (!content.statuses.some((s) => s.key === EXITED_STATUS_KEY)) {
      ctx.addIssue({ code: 'custom', path: ['statuses'], message: `status "${EXITED_STATUS_KEY}" is required` });
    }
    content.federation.ageGroups.forEach((limit, index) => {
      if (index > 0 && limit <= content.federation.ageGroups[index - 1]) ctx.addIssue({ code: 'custom', path: ['federation', 'ageGroups', index], message: 'not ascending' });
    });
    if (new Set(content.federation.reportedFields).size !== content.federation.reportedFields.length) {
      ctx.addIssue({ code: 'custom', path: ['federation', 'reportedFields'], message: 'duplicate field' });
    }
    if (content.ageLimits.trainingUntil < content.ageLimits.childUntil) {
      ctx.addIssue({ code: 'too_small', origin: 'number', minimum: content.ageLimits.childUntil, inclusive: true, path: ['ageLimits', 'trainingUntil'], message: 'trainingUntil < childUntil' });
    }
  });
export type StatuteContent = z.infer<typeof statuteContentSchema>;

export const versionStateSchema = z.enum(['planned', 'current', 'superseded']);
export type VersionState = z.infer<typeof versionStateSchema>;

const noteSchema = z.string().trim().min(1).max(STATUTE_LIMITS.note).nullable();

export const statuteVersionItemSchema = z.object({
  id: idSchema,
  validFrom: isoDateSchema,
  state: versionStateSchema,
  note: z.string().nullable(),
});
export type StatuteVersionItem = z.infer<typeof statuteVersionItemSchema>;

export const statuteVersionsResponseSchema = z.object({ items: z.array(statuteVersionItemSchema) });
export type StatuteVersionsResponse = z.infer<typeof statuteVersionsResponseSchema>;

export const statuteVersionParamsSchema = idParam('versionId');
export type StatuteVersionParams = z.infer<typeof statuteVersionParamsSchema>;

export const statuteVersionDetailsResponseSchema = statuteVersionItemSchema.extend({
  content: statuteContentSchema,
  previous: z.object({ validFrom: isoDateSchema, content: statuteContentSchema }).nullable(),
});
export type StatuteVersionDetails = z.infer<typeof statuteVersionDetailsResponseSchema>;

export const createStatuteVersionBodySchema = z.object({
  validFrom: isoDateSchema,
  note: noteSchema.default(null),
});
export type CreateStatuteVersionBody = z.infer<typeof createStatuteVersionBodySchema>;

export const saveStatuteVersionBodySchema = z.object({
  validFrom: isoDateSchema,
  note: noteSchema,
  content: statuteContentSchema,
});
export type SaveStatuteVersionBody = z.infer<typeof saveStatuteVersionBodySchema>;
