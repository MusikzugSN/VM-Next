import * as z from 'zod';
import { idSchema, shortNameSchema } from '../common/ids.schema';

export const customFieldTypeSchema = z.enum(['text', 'number', 'date', 'select', 'multiselect', 'link', 'boolean']);
export type CustomFieldType = z.infer<typeof customFieldTypeSchema>;

export const fieldOptionSchema = z.object({ id: idSchema, label: z.string().trim().min(1).max(100) });

export const fieldDefinitionSchema = z.object({
  id: idSchema,
  name: z.string(),
  type: customFieldTypeSchema,
  required: z.boolean(),
  position: z.number().int(),
  options: z.array(fieldOptionSchema),
});
export type FieldDefinition = z.infer<typeof fieldDefinitionSchema>;

export const fieldDefinitionsResponseSchema = z.object({ items: z.array(fieldDefinitionSchema) });
export type FieldDefinitionsResponse = z.infer<typeof fieldDefinitionsResponseSchema>;

const fieldOptionInputSchema = z.object({ id: idSchema.optional(), label: z.string().trim().min(1).max(100) });

export const createFieldBodySchema = z.object({
  name: shortNameSchema,
  type: customFieldTypeSchema,
  required: z.boolean().default(false),
  options: z.array(fieldOptionInputSchema).max(100).default([]),
});
export type CreateFieldBody = z.infer<typeof createFieldBodySchema>;

export const updateFieldBodySchema = z.object({
  name: shortNameSchema,
  required: z.boolean(),
  options: z.array(fieldOptionInputSchema).max(100),
});
export type UpdateFieldBody = z.infer<typeof updateFieldBodySchema>;

export const reorderFieldsBodySchema = z.object({ fieldIds: z.array(idSchema).min(1) });
export type ReorderFieldsBody = z.infer<typeof reorderFieldsBodySchema>;


export const fieldUsageResponseSchema = z.object({ scoreCount: z.number().int().nonnegative() });
export type FieldUsageResponse = z.infer<typeof fieldUsageResponseSchema>;
