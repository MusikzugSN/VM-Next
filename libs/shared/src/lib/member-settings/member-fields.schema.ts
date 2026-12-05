import * as z from 'zod';
import { idSchema } from '../common/ids.schema';
import { createFieldBodySchema, fieldDefinitionSchema, updateFieldBodySchema } from '../scores/field-definitions.schema';

export const MEMBER_FIELD_LIMITS = { purpose: { min: 10, max: 500 }, fields: 200, options: 100 } as const;

export const memberFieldPurposeSchema = z.string().trim().min(MEMBER_FIELD_LIMITS.purpose.min).max(MEMBER_FIELD_LIMITS.purpose.max);

export const memberFieldSchema = fieldDefinitionSchema.extend({ purpose: z.string() });
export type MemberField = z.infer<typeof memberFieldSchema>;

export const memberFieldsResponseSchema = z.object({ items: z.array(memberFieldSchema.extend({ valueCount: z.number().int() })) });
export type MemberFieldsResponse = z.infer<typeof memberFieldsResponseSchema>;

export const createMemberFieldBodySchema = createFieldBodySchema.extend({ purpose: memberFieldPurposeSchema });
export type CreateMemberFieldBody = z.infer<typeof createMemberFieldBodySchema>;

export const updateMemberFieldBodySchema = updateFieldBodySchema.extend({ purpose: memberFieldPurposeSchema });
export type UpdateMemberFieldBody = z.infer<typeof updateMemberFieldBodySchema>;

export const memberFieldParamsSchema = z.object({ fieldId: idSchema });
export type MemberFieldParams = z.infer<typeof memberFieldParamsSchema>;
