import * as z from 'zod';
import { idSchema, shortNameSchema } from '../common/ids.schema';
import { customFieldValuesSchema } from '../scores/score-fields.schema';
import { customFieldTypeSchema, fieldOptionSchema } from '../scores/field-definitions.schema';

export const MEMBER_FIELD_LIMITS = { purpose: 500, options: 100, fields: 50 } as const;
export const MEMBER_FIELD_TARGET_PREFIX = 'field:';

export const memberFieldSchema = z.object({
  id: idSchema,
  name: z.string(),
  type: customFieldTypeSchema,
  required: z.boolean(),
  purpose: z.string(),
  position: z.number().int(),
  options: z.array(fieldOptionSchema),
});
export type MemberField = z.infer<typeof memberFieldSchema>;

export const memberFieldsResponseSchema = z.object({ items: z.array(memberFieldSchema) });
export type MemberFieldsResponse = z.infer<typeof memberFieldsResponseSchema>;

const optionInputSchema = z.object({ id: idSchema.optional(), label: z.string().trim().min(1).max(100) });
const purposeSchema = z.string().trim().min(1).max(MEMBER_FIELD_LIMITS.purpose);

export const saveMemberFieldBodySchema = z.object({
  id: idSchema.nullable(),
  name: shortNameSchema,
  type: customFieldTypeSchema,
  required: z.boolean(),
  purpose: purposeSchema,
  options: z.array(optionInputSchema).max(MEMBER_FIELD_LIMITS.options),
});
export type SaveMemberFieldBody = z.infer<typeof saveMemberFieldBodySchema>;

export const memberFieldParamsSchema = z.object({ fieldId: idSchema });
export type MemberFieldParams = z.infer<typeof memberFieldParamsSchema>;

export const reorderMemberFieldsBodySchema = z.object({ fieldIds: z.array(idSchema).min(1).max(MEMBER_FIELD_LIMITS.fields) });
export type ReorderMemberFieldsBody = z.infer<typeof reorderMemberFieldsBodySchema>;

export const memberCustomFieldsResponseSchema = z.object({
  fields: z.array(memberFieldSchema),
  values: customFieldValuesSchema,
  canWrite: z.boolean(),
});
export type MemberCustomFieldsResponse = z.infer<typeof memberCustomFieldsResponseSchema>;

export const saveMemberCustomFieldsBodySchema = z.object({ values: customFieldValuesSchema });
export type SaveMemberCustomFieldsBody = z.infer<typeof saveMemberCustomFieldsBodySchema>;

export function memberFieldTarget(fieldId: string): string {
  return `${MEMBER_FIELD_TARGET_PREFIX}${fieldId}`;
}
