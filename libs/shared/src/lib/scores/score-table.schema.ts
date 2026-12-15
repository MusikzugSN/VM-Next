import * as z from 'zod';
import { idSchema, refSchema } from '../common/ids.schema';
import { cursorQuerySchema, pageSchema, sortDirectionSchema } from '../common/pagination.schema';
import { customFieldValuesSchema, scoreColumnSchema, scoreFixedFieldsSchema } from './score-fields.schema';

export const scoreFilterSchema = z.object({
  column: scoreColumnSchema,
  op: z.enum(['contains', 'eq', 'neq', 'lt', 'gt', 'between', 'in', 'empty', 'not-empty']),
  value: z.union([z.string(), z.number(), z.boolean(), z.array(z.union([z.string(), z.number()]))]).optional(),
});
export type ScoreFilter = z.infer<typeof scoreFilterSchema>;

export const scoreTableQuerySchema = cursorQuerySchema.extend({
  q: z.string().trim().max(100).optional(),
  sort: scoreColumnSchema.default('title'),
  dir: sortDirectionSchema.default('asc'),
  filter: z
    .string()
    .max(4000)
    .transform((s, ctx) => {
      try {
        return JSON.parse(s) as unknown;
      } catch {
        ctx.addIssue({ code: 'custom', message: 'invalid-json' });
        return z.NEVER;
      }
    })
    .pipe(z.array(scoreFilterSchema).max(20))
    .optional(),
  ensembleId: idSchema.optional(),
  tagId: idSchema.optional(),
  folderId: idSchema.optional(),
});
export type ScoreTableQuery = z.infer<typeof scoreTableQuerySchema>;

export const completenessSummarySchema = z.object({
  present: z.number().int(),
  substituted: z.number().int(),
  total: z.number().int(),
});
export type CompletenessSummary = z.infer<typeof completenessSummarySchema>;

export const scoreTableFolderSchema = z.object({ folder: refSchema, number: z.string() });
export type ScoreTableFolder = z.infer<typeof scoreTableFolderSchema>;

export const scoreTableRowSchema = scoreFixedFieldsSchema.extend({
  id: idSchema,
  customFields: customFieldValuesSchema,
  tags: z.array(refSchema),
  folders: z.array(scoreTableFolderSchema),
  completeness: completenessSummarySchema,
});
export type ScoreTableRow = z.infer<typeof scoreTableRowSchema>;

export const scoreTableResponseSchema = pageSchema(scoreTableRowSchema).extend({
  completenessEnsemble: refSchema.nullable(),
  totalCount: z.number().int(),
});
export type ScoreTableResponse = z.infer<typeof scoreTableResponseSchema>;

export const scoreTableExportQuerySchema = scoreTableQuerySchema.omit({ cursor: true, limit: true });
export type ScoreTableExportQuery = z.infer<typeof scoreTableExportQuerySchema>;
