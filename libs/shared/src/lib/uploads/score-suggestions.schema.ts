import * as z from 'zod';
import { queryArray } from '../common/ids.schema';
import { scoreSearchItemSchema } from './score-search.schema';
import { UPLOAD_MAX_FILES } from './upload-sheets.schema';

export const scoreSuggestionsQuerySchema = z.object({
  fileName: queryArray(z.string().min(1).max(255), UPLOAD_MAX_FILES).pipe(z.array(z.string()).min(1)),
});
export type ScoreSuggestionsQuery = z.infer<typeof scoreSuggestionsQuerySchema>;

export const scoreSuggestionsResponseSchema = z.object({
  items: z.array(z.object({ fileName: z.string(), score: scoreSearchItemSchema.nullable() })),
});
export type ScoreSuggestionsResponse = z.infer<typeof scoreSuggestionsResponseSchema>;
