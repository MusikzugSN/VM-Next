import * as z from 'zod';
import { idSchema, isoDateSchema, shortNameSchema } from '../common/ids.schema';
import { statuteKeySchema, statuteVersionItemSchema } from '../member-settings/statute.schema';

export const HONOR_LIMITS = {
  rules: 50,
  conditions: 10,
  years: 99,
  offices: 20,
  officeName: 100,
  reason: 500,
  occasion: 200,
  award: 200,
  note: 200,
} as const;

export const HONOR_KINDS = ['mandatory', 'proposal'] as const;
export const HONOR_AWARDERS = ['federation', 'club'] as const;
export const HONOR_REASON_MODES = ['required', 'optional'] as const;
export const HONOR_COMBINATORS = ['all', 'any'] as const;
export const HONOR_CONDITION_TYPES = ['active-years', 'member-years', 'office-years', 'qualification', 'age', 'honor'] as const;

const yearsSchema = z.number().int().min(1).max(HONOR_LIMITS.years);
const officeNameSchema = z.string().trim().min(1).max(HONOR_LIMITS.officeName);

export const honorConditionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('active-years'), years: yearsSchema }),
  z.object({ type: z.literal('member-years'), years: yearsSchema }),
  z.object({ type: z.literal('office-years'), years: yearsSchema, offices: z.array(officeNameSchema).max(HONOR_LIMITS.offices) }),
  z.object({ type: z.literal('qualification'), typeId: idSchema }),
  z.object({ type: z.literal('age'), years: yearsSchema }),
  z.object({ type: z.literal('honor'), ruleKey: statuteKeySchema }),
]);
export type HonorCondition = z.infer<typeof honorConditionSchema>;
export type HonorConditionType = HonorCondition['type'];

export const honorAwarderSchema = z.enum(HONOR_AWARDERS);
export type HonorAwarder = z.infer<typeof honorAwarderSchema>;

export const honorRuleSchema = z.object({
  key: statuteKeySchema,
  name: shortNameSchema,
  kind: z.enum(HONOR_KINDS),
  awardedBy: honorAwarderSchema,
  consentRequired: z.boolean(),
  reason: z.enum(HONOR_REASON_MODES),
  combinator: z.enum(HONOR_COMBINATORS),
  conditions: z.array(honorConditionSchema).min(1).max(HONOR_LIMITS.conditions),
});
export type HonorRule = z.infer<typeof honorRuleSchema>;

export const honorRulesContentSchema = z
  .object({ rules: z.array(honorRuleSchema).max(HONOR_LIMITS.rules) })
  .superRefine((content, ctx) => {
    const keys = new Set<string>();
    content.rules.forEach((rule, index) => {
      if (keys.has(rule.key)) ctx.addIssue({ code: 'custom', path: ['rules', index, 'key'], message: 'duplicate key' });
      keys.add(rule.key);
    });
    content.rules.forEach((rule, index) =>
      rule.conditions.forEach((condition, c) => {
        if (condition.type === 'honor' && (condition.ruleKey === rule.key || !keys.has(condition.ruleKey))) {
          ctx.addIssue({ code: 'custom', path: ['rules', index, 'conditions', c, 'ruleKey'], message: 'unknown honor' });
        }
      }),
    );
  });
export type HonorRulesContent = z.infer<typeof honorRulesContentSchema>;

export const honorRulesQuerySchema = z.object({ versionId: idSchema.optional() });
export type HonorRulesQuery = z.infer<typeof honorRulesQuerySchema>;

export const honorRulesResponseSchema = z.object({
  version: statuteVersionItemSchema.nullable(),
  versions: z.array(statuteVersionItemSchema),
  rules: z.array(honorRuleSchema),
  previous: z.array(honorRuleSchema).nullable(),
  qualificationTypes: z.array(z.object({ id: idSchema, name: z.string() })),
  offices: z.array(z.string()),
});
export type HonorRulesResponse = z.infer<typeof honorRulesResponseSchema>;

export const createHonorRuleVersionBodySchema = z.object({
  validFrom: isoDateSchema,
  note: z.string().trim().min(1).max(HONOR_LIMITS.note).nullable().default(null),
});
export type CreateHonorRuleVersionBody = z.infer<typeof createHonorRuleVersionBodySchema>;

export const honorRuleVersionParamsSchema = z.object({ versionId: idSchema });
export type HonorRuleVersionParams = z.infer<typeof honorRuleVersionParamsSchema>;

export const saveHonorRuleBodySchema = z.object({ previousKey: statuteKeySchema.nullable(), rule: honorRuleSchema });
export type SaveHonorRuleBody = z.infer<typeof saveHonorRuleBodySchema>;

export const removeHonorRuleBodySchema = z.object({ key: statuteKeySchema });
export type RemoveHonorRuleBody = z.infer<typeof removeHonorRuleBodySchema>;

export const previewHonorRuleBodySchema = z.object({ rule: honorRuleSchema });
export type PreviewHonorRuleBody = z.infer<typeof previewHonorRuleBodySchema>;

export const previewHonorRuleResponseSchema = z.object({ years: z.array(z.object({ year: z.number().int(), count: z.number().int() })) });
export type PreviewHonorRuleResponse = z.infer<typeof previewHonorRuleResponseSchema>;
