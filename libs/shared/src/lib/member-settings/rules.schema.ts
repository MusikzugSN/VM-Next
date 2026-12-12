import * as z from 'zod';
import { idParam, idSchema, isoDateSchema } from '../common/ids.schema';
import { honorRuleSchema } from '../honors/honor-rules.schema';
import {
  ageLimitsSchema,
  exitReasonSchema,
  federationSchema,
  memberStatusSchema,
  membershipModelSchema,
  noticePeriodSchema,
  statuteKeySchema,
  statuteLinksSchema,
  votingRuleSchema,
} from './statute.schema';

export const RULE_KINDS = ['model', 'status', 'exit-reason', 'notice', 'age-limits', 'voting', 'federation', 'links', 'honor-rule'] as const;
export type RuleKind = (typeof RULE_KINDS)[number];

export const RULE_GROUPS = ['membership', 'rights', 'honors'] as const;
export type RuleGroup = (typeof RULE_GROUPS)[number];

export const RULE_KIND_GROUP: Record<RuleKind, RuleGroup> = {
  model: 'membership',
  status: 'membership',
  'exit-reason': 'membership',
  notice: 'membership',
  'age-limits': 'membership',
  voting: 'rights',
  federation: 'rights',
  links: 'rights',
  'honor-rule': 'honors',
};

export const SINGLE_RULE_KINDS = ['notice', 'age-limits', 'voting', 'federation', 'links'] as const satisfies readonly RuleKind[];
export type SingleRuleKind = (typeof SINGLE_RULE_KINDS)[number];

export function isSingleRuleKind(kind: RuleKind): kind is SingleRuleKind {
  return (SINGLE_RULE_KINDS as readonly RuleKind[]).includes(kind);
}

export const STATUTE_RULE_KINDS = ['model', 'status', 'exit-reason', 'notice', 'age-limits', 'voting', 'federation', 'links'] as const satisfies readonly RuleKind[];

export const RULE_SINCE_ALWAYS = '1900-01-01';

export const RULE_VERSION_STATES = ['past', 'current', 'planned'] as const;
export type RuleVersionState = (typeof RULE_VERSION_STATES)[number];

export const RULE_SAVE_MODES = ['from', 'correct'] as const;
export type RuleSaveMode = (typeof RULE_SAVE_MODES)[number];

export const modelRuleDataSchema = membershipModelSchema.omit({ key: true });
export const statusRuleDataSchema = memberStatusSchema.omit({ key: true });
export const exitReasonRuleDataSchema = exitReasonSchema.omit({ key: true });
export const honorRuleDataSchema = honorRuleSchema.omit({ key: true });

export const RULE_DATA_SCHEMAS = {
  model: modelRuleDataSchema,
  status: statusRuleDataSchema,
  'exit-reason': exitReasonRuleDataSchema,
  notice: noticePeriodSchema,
  'age-limits': ageLimitsSchema,
  voting: votingRuleSchema,
  federation: federationSchema,
  links: statuteLinksSchema,
  'honor-rule': honorRuleDataSchema,
} as const satisfies Record<RuleKind, z.ZodType>;

export type RuleData<K extends RuleKind = RuleKind> = z.infer<(typeof RULE_DATA_SCHEMAS)[K]>;

const versionBase = { id: idSchema, validFrom: isoDateSchema, validTo: isoDateSchema.nullable(), state: z.enum(RULE_VERSION_STATES) };

function ruleItem<K extends RuleKind>(kind: K) {
  return z.object({ kind: z.literal(kind), key: statuteKeySchema, versions: z.array(z.object({ ...versionBase, data: RULE_DATA_SCHEMAS[kind] })).min(1) });
}

export const ruleItemSchema = z.discriminatedUnion('kind', [
  ruleItem('model'),
  ruleItem('status'),
  ruleItem('exit-reason'),
  ruleItem('notice'),
  ruleItem('age-limits'),
  ruleItem('voting'),
  ruleItem('federation'),
  ruleItem('links'),
  ruleItem('honor-rule'),
]);
export type RuleItem = z.infer<typeof ruleItemSchema>;
export type RuleVersion = RuleItem['versions'][number];

export function versionsOf(item: RuleItem): readonly RuleVersion[] {
  return item.versions;
}

export const rulesResponseSchema = z.object({
  today: isoDateSchema,
  items: z.array(ruleItemSchema),
  qualificationTypes: z.array(z.object({ id: idSchema, name: z.string() })),
  offices: z.array(z.string()),
});
export type RulesResponse = z.infer<typeof rulesResponseSchema>;

const saveBase = { key: statuteKeySchema.nullable(), mode: z.enum(RULE_SAVE_MODES), versionId: idSchema.nullable(), validFrom: isoDateSchema, validTo: isoDateSchema.nullable() };

function saveOption<K extends RuleKind>(kind: K) {
  return z.object({ kind: z.literal(kind), data: RULE_DATA_SCHEMAS[kind], ...saveBase });
}

export const saveRuleBodySchema = z
  .discriminatedUnion('kind', [
    saveOption('model'),
    saveOption('status'),
    saveOption('exit-reason'),
    saveOption('notice'),
    saveOption('age-limits'),
    saveOption('voting'),
    saveOption('federation'),
    saveOption('links'),
    saveOption('honor-rule'),
  ])
  .superRefine((body, ctx) => {
    if (body.validTo !== null && body.validTo < body.validFrom) ctx.addIssue({ code: 'custom', path: ['validTo'], message: 'validTo before validFrom' });
    if (body.mode === 'correct' && body.versionId === null) ctx.addIssue({ code: 'custom', path: ['versionId'], message: 'versionId required' });
  });
export type SaveRuleBody = z.infer<typeof saveRuleBodySchema>;

export const ruleVersionParamsSchema = idParam('versionId');
export type RuleVersionParams = z.infer<typeof ruleVersionParamsSchema>;

export interface NamedRuleVersion {
  kind: RuleKind;
  key: string | null;
  validFrom: string;
  validTo: string | null;
  data: unknown;
}

function comparableName(data: unknown): string {
  return data !== null && typeof data === 'object' && 'name' in data && typeof data.name === 'string' ? data.name.trim().toLowerCase() : '';
}

export function ruleNameTaken(version: NamedRuleVersion, others: readonly NamedRuleVersion[]): boolean {
  const name = comparableName(version.data);
  if (!name || isSingleRuleKind(version.kind)) return false;
  return others.some(
    (o) =>
      o.kind === version.kind &&
      o.key !== version.key &&
      comparableName(o.data) === name &&
      (o.validTo === null || o.validTo >= version.validFrom) &&
      (version.validTo === null || version.validTo >= o.validFrom),
  );
}

export function ruleVersionAt<V extends { validFrom: string; validTo: string | null }>(versions: readonly V[], date: string): V | undefined {
  return versions.find((v) => v.validFrom <= date && (v.validTo === null || v.validTo >= date));
}
