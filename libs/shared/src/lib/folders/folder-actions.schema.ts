import * as z from 'zod';
import { idSchema, queryArray, shortNameSchema } from '../common/ids.schema';
import { folderNumberSchema, folderNumberSuffixSchema } from './folder-entries.schema';
import { folderNumberKey } from './folder-numbering';

export const createFolderBodySchema = z.object({
  ensembleId: idSchema,
  name: shortNameSchema,
  showInMyArea: z.boolean().default(false),
});
export type CreateFolderBody = z.infer<typeof createFolderBodySchema>;


export const setVisibilityBodySchema = z.object({ showInMyArea: z.boolean() });
export type SetVisibilityBody = z.infer<typeof setVisibilityBodySchema>;

export const folderScoreNumberBodySchema = z.object({
  scoreId: idSchema,
  number: folderNumberSchema,
  numberSuffix: folderNumberSuffixSchema.default(null),
});
export type FolderScoreNumberBody = z.infer<typeof folderScoreNumberBodySchema>;

export const folderRemoveScoreBodySchema = z.object({ scoreId: idSchema });
export type FolderRemoveScoreBody = z.infer<typeof folderRemoveScoreBodySchema>;

export const FOLDER_ADD_SCORES_MAX = 100;
export const FOLDER_START_NUMBER_PATTERN = /^[0-9]{1,10}$/;

export const folderNumberingQuerySchema = z.object({
  scoreId: queryArray(idSchema, FOLDER_ADD_SCORES_MAX).optional(),
});
export type FolderNumberingQuery = z.infer<typeof folderNumberingQuerySchema>;

export const folderNumberingResponseSchema = z.object({
  startNumber: z.string(),
  takenNumbers: z.array(z.string()),
  containedScoreIds: z.array(idSchema),
});
export type FolderNumberingResponse = z.infer<typeof folderNumberingResponseSchema>;

export const folderAddScoresEntrySchema = z.object({
  scoreId: idSchema,
  number: folderNumberSchema.optional(),
  numberSuffix: folderNumberSuffixSchema.default(null),
});
export type FolderAddScoresEntry = z.infer<typeof folderAddScoresEntrySchema>;

export const folderAddScoresBodySchema = z
  .object({
    startNumber: z.string().trim().regex(FOLDER_START_NUMBER_PATTERN).optional(),
    entries: z.array(folderAddScoresEntrySchema).min(1).max(FOLDER_ADD_SCORES_MAX),
  })
  .superRefine((body, ctx) => {
    const scores = new Set<string>();
    const numbers = new Set<string>();
    body.entries.forEach((entry, index) => {
      if (scores.has(entry.scoreId)) ctx.addIssue({ code: 'custom', path: ['entries', index, 'scoreId'], message: 'duplicate' });
      scores.add(entry.scoreId);
      if (entry.number === undefined) {
        if (entry.numberSuffix !== null) ctx.addIssue({ code: 'custom', path: ['entries', index, 'number'], message: 'required' });
        return;
      }
      const key = folderNumberKey(entry.number, entry.numberSuffix);
      if (numbers.has(key)) ctx.addIssue({ code: 'custom', path: ['entries', index, 'number'], message: 'taken' });
      numbers.add(key);
    });
  });
export type FolderAddScoresBody = z.infer<typeof folderAddScoresBodySchema>;

export const folderAddScoresResponseSchema = z.object({
  added: z.array(z.object({ scoreId: idSchema, number: z.string() })),
  skipped: z.array(idSchema),
});
export type FolderAddScoresResponse = z.infer<typeof folderAddScoresResponseSchema>;
