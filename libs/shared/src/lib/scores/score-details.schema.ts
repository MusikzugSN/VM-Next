import * as z from 'zod';
import { idSchema, isoDateTimeSchema, refSchema } from '../common/ids.schema';
import { folderNumberSchema, folderNumberSuffixSchema } from '../folders/folder-entries.schema';
import { customFieldValuesSchema, scoreFixedFieldsSchema } from './score-fields.schema';

export const SCORE_CREATE_FOLDERS_MAX = 20;

export const scoreDetailsResponseSchema = scoreFixedFieldsSchema.extend({
  id: idSchema,
  customFields: customFieldValuesSchema,
  tags: z.array(refSchema),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});
export type ScoreDetailsResponse = z.infer<typeof scoreDetailsResponseSchema>;

export const createScoreFolderSchema = z.object({
  folderId: idSchema,
  number: folderNumberSchema.optional(),
  numberSuffix: folderNumberSuffixSchema.default(null),
});
export type CreateScoreFolder = z.infer<typeof createScoreFolderSchema>;

export const createScoreBodySchema = scoreFixedFieldsSchema
  .extend({
    customFields: customFieldValuesSchema.default({}),
    tagIds: z.array(idSchema).max(50).default([]),
    folders: z.array(createScoreFolderSchema).max(SCORE_CREATE_FOLDERS_MAX).default([]),
  })
  .superRefine((body, ctx) => {
    const seen = new Set<string>();
    body.folders.forEach((folder, index) => {
      if (seen.has(folder.folderId)) ctx.addIssue({ code: 'custom', path: ['folders', index, 'folderId'], message: 'duplicate' });
      seen.add(folder.folderId);
      if (folder.number === undefined && folder.numberSuffix !== null) ctx.addIssue({ code: 'custom', path: ['folders', index, 'number'], message: 'required' });
    });
  });
export type CreateScoreBody = z.infer<typeof createScoreBodySchema>;

export const updateScoreDetailsBodySchema = scoreFixedFieldsSchema.extend({
  customFields: customFieldValuesSchema,
  tagIds: z.array(idSchema).max(50),
});
export type UpdateScoreDetailsBody = z.infer<typeof updateScoreDetailsBodySchema>;
